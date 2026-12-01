"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth-helpers";
import { recomputeAndSnapshot } from "@/lib/scoring-data";
import { generatePostPlacementTasks, generateDuePlaybookTasks, fireEventTriggeredTasks } from "@/lib/playbook-automation";
import { completeTask } from "@/lib/task-core";
import { draftOutreachMessage } from "@/lib/draft-outreach";
import { sendSlackDM } from "@/lib/slack";
import { LIFECYCLE_STAGE_LABEL } from "@/lib/lifecycle";
import { computeHealthForAccounts } from "@/lib/scoring-data";
import type { ScoreValue } from "@prisma/client";

export async function updateIndicatorScoreAction(formData: FormData) {
  const user = await requireUser();
  const accountId = String(formData.get("accountId"));
  const indicatorId = String(formData.get("indicatorId"));
  const value = String(formData.get("value")) as ScoreValue;
  const note = (formData.get("note") as string) || null;

  await prisma.indicatorScore.create({
    data: { accountId, indicatorId, value, note, scoredById: user.id, source: "manual" },
  });

  const indicator = await prisma.indicatorDef.findUnique({ where: { id: indicatorId } });
  await prisma.activityEntry.create({
    data: {
      accountId,
      type: "SCORE_CHANGE",
      content: `${indicator?.label ?? "Indicator"} set to ${value}${note ? ` — ${note}` : ""}`,
      createdById: user.id,
    },
  });

  await recomputeAndSnapshot(accountId);
  await fireEventTriggeredTasks(accountId, indicatorId, value);
  revalidatePath(`/accounts/${accountId}`);
  revalidatePath("/accounts");
  revalidatePath("/");
}

export async function updateAccountFieldsAction(formData: FormData) {
  await requireUser();
  const accountId = String(formData.get("accountId"));
  const previous = await prisma.account.findUniqueOrThrow({ where: { id: accountId } });

  const lastPlacementDateRaw = formData.get("lastPlacementDate") as string;

  const updated = await prisma.account.update({
    where: { id: accountId },
    data: {
      segmentKey: String(formData.get("segmentKey")),
      ownerId: String(formData.get("ownerId")),
      sponsorId: (formData.get("sponsorId") as string) || null,
      // Core loop — distinct from the owner/segment above. Status is the
      // manual active/dormant/lost/review field; salesRep/clientPartner are
      // who gets pinged in Slack. All optional during rollout.
      salesRepId: (formData.get("salesRepId") as string) || null,
      clientPartnerId: (formData.get("clientPartnerId") as string) || null,
      status: (formData.get("status") as "ACTIVE" | "DORMANT" | "LOST" | "REVIEW") || "ACTIVE",
      ttmRevenue: Number(formData.get("ttmRevenue") ?? 0),
      searchesCompleted: Number(formData.get("searchesCompleted") ?? 0),
      lastPlacementDate: lastPlacementDateRaw ? new Date(lastPlacementDateRaw) : null,
      dropped: formData.get("dropped") === "on",
      notes: (formData.get("notes") as string) || null,
    },
  });

  const placementChanged =
    updated.lastPlacementDate && updated.lastPlacementDate.getTime() !== previous.lastPlacementDate?.getTime();

  if (placementChanged) {
    await generatePostPlacementTasks(accountId, updated.lastPlacementDate!);
  }

  if (updated.segmentKey !== previous.segmentKey) {
    // Segment determines which indicator weights apply — rescoring is required, not optional.
    await recomputeAndSnapshot(accountId);
  }

  revalidatePath(`/accounts/${accountId}`);
  revalidatePath("/accounts");
  revalidatePath("/");
}

export async function generatePlaybookTasksAction(formData: FormData) {
  await requireUser();
  const accountId = String(formData.get("accountId"));
  await generateDuePlaybookTasks(accountId);
  revalidatePath(`/accounts/${accountId}`);
}

export async function createTaskAction(formData: FormData) {
  const user = await requireUser();
  const accountId = String(formData.get("accountId"));
  await prisma.task.create({
    data: {
      accountId,
      title: String(formData.get("title")),
      description: (formData.get("description") as string) || null,
      dueDate: new Date(String(formData.get("dueDate"))),
      ownerId: (formData.get("ownerId") as string) || user.id,
    },
  });
  revalidatePath(`/accounts/${accountId}`);
  revalidatePath("/");
}

export async function completeTaskAction(formData: FormData) {
  const user = await requireUser();
  const taskId = String(formData.get("taskId"));
  const accountId = String(formData.get("accountId"));
  await completeTask(taskId, user.id);
  revalidatePath(`/accounts/${accountId}`);
  revalidatePath("/");
}

/**
 * Manual "Nudge again" — callable by anyone on any account (exec-wide action,
 * per the plan), regardless of whether a draft/nudge already went out. Drafts
 * on demand if the task has none yet, then (re)sends via Slack — a no-op,
 * logged, if Slack isn't connected.
 */
export async function nudgeOwnerAction(formData: FormData) {
  await requireUser();
  const taskId = String(formData.get("taskId"));
  const accountId = String(formData.get("accountId"));

  const task = await prisma.task.findUniqueOrThrow({
    where: { id: taskId },
    include: { owner: true, account: { include: { segment: true, contacts: true } } },
  });

  let draftContent = task.draftContent;
  if (!draftContent) {
    const health = (await computeHealthForAccounts([accountId])).get(accountId);
    const champion = task.account.contacts.find((c) => c.roleType === "CHAMPION" && !c.departed);
    draftContent = await draftOutreachMessage({
      accountName: task.account.name,
      segmentLabel: task.account.segment.label,
      lifecycleLabel: health?.lifecycleStage ? LIFECYCLE_STAGE_LABEL[health.lifecycleStage] : "Unknown",
      ownerName: task.owner.name,
      taskTitle: task.title,
      taskDescription: task.description,
      championName: champion?.name ?? null,
      championTitle: champion?.title ?? null,
      missingIndicatorLabels: health?.breakdown.missingIndicatorLabels ?? [],
    });
  }

  const sent = await sendSlackDM(task.owner.slackUserId, task.id, task.title, draftContent);

  await prisma.task.update({
    where: { id: taskId },
    data: {
      draftContent,
      ...(sent ? { nudgeSentAt: new Date(), slackChannelId: sent.channel, slackMessageTs: sent.ts } : {}),
    },
  });

  revalidatePath(`/accounts/${accountId}`);
  revalidatePath("/");
}

export async function addActivityNoteAction(formData: FormData) {
  const user = await requireUser();
  const accountId = String(formData.get("accountId"));
  const content = String(formData.get("content"));
  if (!content.trim()) return;
  await prisma.activityEntry.create({
    data: { accountId, type: "NOTE", content, createdById: user.id },
  });
  revalidatePath(`/accounts/${accountId}`);
}
