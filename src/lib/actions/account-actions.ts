"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth-helpers";
import { recomputeAndSnapshot } from "@/lib/scoring-data";
import type { ScoreValue } from "@prisma/client";

export async function updateIndicatorScoreAction(formData: FormData) {
  const user = await requireUser();
  const accountId = String(formData.get("accountId"));
  const indicatorId = String(formData.get("indicatorId"));
  const value = String(formData.get("value")) as ScoreValue;
  const note = (formData.get("note") as string) || null;

  await prisma.indicatorScore.create({
    data: { accountId, indicatorId, value, note, scoredById: user.id },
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
  revalidatePath(`/accounts/${accountId}`);
  revalidatePath("/accounts");
  revalidatePath("/");
}

export async function updateAccountFieldsAction(formData: FormData) {
  await requireUser();
  const accountId = String(formData.get("accountId"));
  const previous = await prisma.account.findUniqueOrThrow({ where: { id: accountId } });

  const lastPlacementDateRaw = formData.get("lastPlacementDate") as string;
  const nextActionDueDateRaw = formData.get("nextActionDueDate") as string;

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
      nextAction: (formData.get("nextAction") as string) || null,
      nextActionOwnerId: (formData.get("nextActionOwnerId") as string) || null,
      nextActionDueDate: nextActionDueDateRaw ? new Date(nextActionDueDateRaw) : null,
    },
  });

  const placementChanged =
    updated.lastPlacementDate && updated.lastPlacementDate.getTime() !== previous.lastPlacementDate?.getTime();

  if (placementChanged) {
    await generatePostPlacementTasks(accountId, updated.lastPlacementDate!);
  }

  revalidatePath(`/accounts/${accountId}`);
  revalidatePath("/accounts");
  revalidatePath("/");
}

async function generatePostPlacementTasks(accountId: string, placementDate: Date) {
  const account = await prisma.account.findUniqueOrThrow({ where: { id: accountId } });
  const playbookTasks = await prisma.playbookTask.findMany({
    where: { cadence: "post_placement_90d", playbook: { segmentKey: account.segmentKey } },
  });

  for (const template of playbookTasks) {
    const dueDate = new Date(placementDate.getTime() + (template.offsetDays ?? 90) * 24 * 60 * 60 * 1000);
    const exists = await prisma.task.findFirst({
      where: { accountId, sourcePlaybookTaskId: template.id, dueDate },
    });
    if (!exists) {
      await prisma.task.create({
        data: {
          accountId,
          title: template.title,
          description: template.description,
          dueDate,
          ownerId: account.ownerId,
          sourcePlaybookTaskId: template.id,
        },
      });
    }
  }
}

export async function generatePlaybookTasksAction(formData: FormData) {
  await requireUser();
  const accountId = String(formData.get("accountId"));
  const account = await prisma.account.findUniqueOrThrow({ where: { id: accountId } });

  const recurringTasks = await prisma.playbookTask.findMany({
    where: {
      cadence: { in: ["quarterly", "semiannual", "annual"] },
      playbook: { segmentKey: account.segmentKey },
    },
  });

  const now = new Date();
  for (const template of recurringTasks) {
    const hasOpenTask = await prisma.task.findFirst({
      where: { accountId, sourcePlaybookTaskId: template.id, status: "OPEN" },
    });
    if (hasOpenTask) continue;

    const dueDate = new Date(now.getTime() + (template.offsetDays ?? 90) * 24 * 60 * 60 * 1000);
    await prisma.task.create({
      data: {
        accountId,
        title: template.title,
        description: template.description,
        dueDate,
        ownerId: account.ownerId,
        sourcePlaybookTaskId: template.id,
      },
    });
  }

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
