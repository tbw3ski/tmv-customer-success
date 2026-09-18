import "server-only";
import { prisma } from "@/lib/prisma";

const SNOOZE_DAYS = 7;

/**
 * Marks a task done and logs it — extracted from the form action so the
 * Slack "Mark done" button (src/app/api/slack/interactions/route.ts) can call
 * the exact same logic. The owner who clicked in Slack is who the DM went to;
 * no reverse lookup needed, callers just pass whichever user is responsible
 * for the activity-log attribution.
 */
export async function completeTask(taskId: string, actingUserId: string) {
  const task = await prisma.task.update({
    where: { id: taskId },
    data: { status: "DONE", completedAt: new Date() },
  });
  await prisma.activityEntry.create({
    data: { accountId: task.accountId, type: "TASK_COMPLETED", content: `Completed: ${task.title}`, createdById: actingUserId },
  });
  return task;
}

/** Bumps a task's due date by a week — the Slack "Snooze 1 week" button's handler. */
export async function snoozeTask(taskId: string, actingUserId: string) {
  const task = await prisma.task.findUniqueOrThrow({ where: { id: taskId } });
  const newDueDate = new Date(task.dueDate.getTime() + SNOOZE_DAYS * 24 * 60 * 60 * 1000);
  const updated = await prisma.task.update({ where: { id: taskId }, data: { dueDate: newDueDate } });
  await prisma.activityEntry.create({
    data: { accountId: task.accountId, type: "NOTE", content: `Snoozed 1 week: ${task.title}`, createdById: actingUserId },
  });
  return updated;
}
