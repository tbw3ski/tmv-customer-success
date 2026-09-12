import "server-only";
import { prisma } from "@/lib/prisma";
import { recomputeAndSnapshot } from "@/lib/scoring-data";

const RECURRING_CADENCES = ["quarterly", "semiannual", "annual"];

/** Post-placement tasks are triggered by an event we already capture explicitly: a placement date being set. */
export async function generatePostPlacementTasks(accountId: string, placementDate: Date) {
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
        data: { accountId, title: template.title, description: template.description, dueDate, ownerId: account.ownerId, sourcePlaybookTaskId: template.id },
      });
    }
  }
}

/**
 * Generates any recurring segment-cadence tasks (quarterly/semiannual/annual)
 * not already open for this account. Shared by the manual "generate now"
 * button and the daily automation job — same logic either way, the button is
 * just a way to run it early rather than wait for the schedule.
 */
export async function generateDuePlaybookTasks(accountId: string) {
  const account = await prisma.account.findUniqueOrThrow({ where: { id: accountId } });

  const recurringTasks = await prisma.playbookTask.findMany({
    where: { cadence: { in: RECURRING_CADENCES }, playbook: { segmentKey: account.segmentKey } },
  });

  const now = new Date();
  let created = 0;
  for (const template of recurringTasks) {
    const hasOpenTask = await prisma.task.findFirst({
      where: { accountId, sourcePlaybookTaskId: template.id, status: "OPEN" },
    });
    if (hasOpenTask) continue;

    const dueDate = new Date(now.getTime() + (template.offsetDays ?? 90) * 24 * 60 * 60 * 1000);
    await prisma.task.create({
      data: { accountId, title: template.title, description: template.description, dueDate, ownerId: account.ownerId, sourcePlaybookTaskId: template.id },
    });
    created++;
  }
  return created;
}

/**
 * The "event trigger" playbook layer: when an indicator with a matching
 * PlaybookTask.triggerIndicatorKey is graded RED, fire that task immediately
 * rather than waiting for a scheduled cadence check. Called synchronously
 * right after a score is recorded (real-time for the one write path we
 * control today) and re-checked by the daily job as a backstop for any other
 * writer (a future automated source) that might bypass that action.
 */
export async function fireEventTriggeredTasks(accountId: string, indicatorId: string, value: string) {
  if (value !== "RED") return 0;

  const indicator = await prisma.indicatorDef.findUnique({ where: { id: indicatorId } });
  if (!indicator) return 0;

  const account = await prisma.account.findUniqueOrThrow({ where: { id: accountId } });
  const triggeredTemplates = await prisma.playbookTask.findMany({
    where: { triggerIndicatorKey: indicator.key },
  });

  let created = 0;
  for (const template of triggeredTemplates) {
    const hasOpenTask = await prisma.task.findFirst({
      where: { accountId, sourcePlaybookTaskId: template.id, status: "OPEN" },
    });
    if (hasOpenTask) continue;

    const dueDate = new Date(Date.now() + (template.offsetDays ?? 2) * 24 * 60 * 60 * 1000);
    await prisma.task.create({
      data: { accountId, title: template.title, description: template.description, dueDate, ownerId: account.ownerId, sourcePlaybookTaskId: template.id },
    });
    await prisma.activityEntry.create({
      data: {
        accountId,
        type: "SCORE_CHANGE",
        content: `${indicator.label} triggered escalation: ${template.title}`,
        createdById: account.ownerId,
      },
    });
    created++;
  }
  return created;
}

/**
 * Backstop for the event-trigger layer: re-checks every indicator that has
 * at least one PlaybookTask.triggerIndicatorKey pointing at it, against this
 * account's current grade. fireEventTriggeredTasks is already idempotent
 * (skips if an open task from that template exists), so this is safe to run
 * on a schedule even though the same check also runs synchronously whenever
 * a score is recorded manually — it exists for any future writer that
 * bypasses that action (a direct automated write, for instance).
 */
async function runEventTriggerBackstop(accountId: string): Promise<number> {
  const triggerRows = await prisma.playbookTask.findMany({
    where: { triggerIndicatorKey: { not: null } },
    select: { triggerIndicatorKey: true },
    distinct: ["triggerIndicatorKey"],
  });

  let created = 0;
  for (const { triggerIndicatorKey } of triggerRows) {
    if (!triggerIndicatorKey) continue;
    const indicator = await prisma.indicatorDef.findUnique({ where: { key: triggerIndicatorKey } });
    if (!indicator) continue;

    const latest = await prisma.indicatorScore.findFirst({
      where: { accountId, indicatorId: indicator.id },
      orderBy: { scoredAt: "desc" },
    });
    if (latest) created += await fireEventTriggeredTasks(accountId, indicator.id, latest.value);
  }
  return created;
}

export type DailyAutomationResult = {
  accountsProcessed: number;
  tasksGenerated: number;
  triggersFired: number;
};

/**
 * The one daily job (see README/plan): recompute health for every account,
 * generate any due recurring playbook tasks, and catch any event-triggered
 * tasks that should exist but don't yet. Called by /api/cron/daily and by
 * nothing else — this is intentionally the only place that loops all
 * accounts, so cost/behavior stays predictable as the book grows.
 */
export async function runDailyAutomation(): Promise<DailyAutomationResult> {
  const accounts = await prisma.account.findMany({ select: { id: true } });

  let tasksGenerated = 0;
  let triggersFired = 0;
  for (const { id } of accounts) {
    await recomputeAndSnapshot(id);
    tasksGenerated += await generateDuePlaybookTasks(id);
    triggersFired += await runEventTriggerBackstop(id);
  }

  return { accountsProcessed: accounts.length, tasksGenerated, triggersFired };
}
