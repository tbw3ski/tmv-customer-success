"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth-helpers";
import { recomputeAndSnapshot } from "@/lib/scoring-data";
import { generatePostPlacementTasks, generateDuePlaybookTasks, fireEventTriggeredTasks } from "@/lib/playbook-automation";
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
  const task = await prisma.task.update({
    where: { id: taskId },
    data: { status: "DONE", completedAt: new Date() },
  });
  await prisma.activityEntry.create({
    data: { accountId, type: "TASK_COMPLETED", content: `Completed: ${task.title}`, createdById: user.id },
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
