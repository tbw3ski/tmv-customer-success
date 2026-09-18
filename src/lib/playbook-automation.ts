import "server-only";
import { prisma } from "@/lib/prisma";
import { recomputeAndSnapshot, computeHealthForAccounts } from "@/lib/scoring-data";
import { draftOutreachMessage } from "@/lib/draft-outreach";
import { sendSlackDM } from "@/lib/slack";
import { LIFECYCLE_STAGE_LABEL } from "@/lib/lifecycle";
import type { ActivityType, ScoreValue } from "@prisma/client";

// A composite score drop of this size or more between an account's two most recent
// snapshots (one grading cycle) fires the SCORE_FALLING event trigger.
const FALLING_SCORE_DROP = 0.15;

const RECURRING_CADENCES = ["quarterly", "semiannual", "annual"];

/**
 * When a template is marked requiresOutreachDraft, drafts a message and sends
 * a Slack nudge the moment its task is generated — internal-only tasks (the
 * vast majority) skip this entirely. sendSlackDM already no-ops safely
 * without SLACK_BOT_TOKEN or a resolved owner slackUserId; draftOutreachMessage
 * falls back to a labeled placeholder without ANTHROPIC_API_KEY. Either way,
 * task generation itself never fails because drafting or Slack is unavailable.
 */
async function draftAndNudgeIfNeeded(
  taskId: string,
  template: { title: string; description: string | null; requiresOutreachDraft: boolean },
  accountId: string,
  ownerId: string
) {
  if (!template.requiresOutreachDraft) return;

  const [account, healthByAccount, owner] = await Promise.all([
    prisma.account.findUniqueOrThrow({ where: { id: accountId }, include: { segment: true, contacts: true } }),
    computeHealthForAccounts([accountId]),
    prisma.user.findUniqueOrThrow({ where: { id: ownerId } }),
  ]);
  const health = healthByAccount.get(accountId);
  const champion = account.contacts.find((c) => c.roleType === "CHAMPION" && !c.departed);

  const draftContent = await draftOutreachMessage({
    accountName: account.name,
    segmentLabel: account.segment.label,
    lifecycleLabel: health?.lifecycleStage ? LIFECYCLE_STAGE_LABEL[health.lifecycleStage] : "Unknown",
    ownerName: owner.name,
    taskTitle: template.title,
    taskDescription: template.description,
    championName: champion?.name ?? null,
    championTitle: champion?.title ?? null,
    missingIndicatorLabels: health?.breakdown.missingIndicatorLabels ?? [],
  });

  const sent = await sendSlackDM(owner.slackUserId, taskId, template.title, draftContent);

  await prisma.task.update({
    where: { id: taskId },
    data: {
      draftContent,
      ...(sent ? { nudgeSentAt: new Date(), slackChannelId: sent.channel, slackMessageTs: sent.ts } : {}),
    },
  });
}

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
      const created = await prisma.task.create({
        data: { accountId, title: template.title, description: template.description, dueDate, ownerId: account.ownerId, sourcePlaybookTaskId: template.id },
      });
      await draftAndNudgeIfNeeded(created.id, template, accountId, account.ownerId);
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
    const createdTask = await prisma.task.create({
      data: { accountId, title: template.title, description: template.description, dueDate, ownerId: account.ownerId, sourcePlaybookTaskId: template.id },
    });
    await draftAndNudgeIfNeeded(createdTask.id, template, accountId, account.ownerId);
    created++;
  }
  return created;
}

/**
 * The general event-trigger playbook layer: fires every PlaybookTask whose
 * triggerKey (and triggerValue, when given) matches, regardless of what raised
 * the event — an indicator graded a specific value (see fireEventTriggeredTasks
 * below) or a named system event like "CHAMPION_DEPARTED" or "SCORE_FALLING"
 * (triggerValue is meaningless for those — omit it to match on key alone).
 * Idempotent: skips a template if an open task from it already exists.
 */
export async function fireTasksForTriggerKey(
  accountId: string,
  triggerKey: string,
  activityLabel: string,
  activityType: ActivityType = "NOTE",
  triggerValue?: ScoreValue
): Promise<number> {
  const account = await prisma.account.findUniqueOrThrow({ where: { id: accountId } });
  const triggeredTemplates = await prisma.playbookTask.findMany({
    where: { triggerKey, ...(triggerValue ? { triggerValue } : {}) },
  });

  let created = 0;
  for (const template of triggeredTemplates) {
    const hasOpenTask = await prisma.task.findFirst({
      where: { accountId, sourcePlaybookTaskId: template.id, status: "OPEN" },
    });
    if (hasOpenTask) continue;

    const dueDate = new Date(Date.now() + (template.offsetDays ?? 2) * 24 * 60 * 60 * 1000);
    const createdTask = await prisma.task.create({
      data: { accountId, title: template.title, description: template.description, dueDate, ownerId: account.ownerId, sourcePlaybookTaskId: template.id },
    });
    await draftAndNudgeIfNeeded(createdTask.id, template, accountId, account.ownerId);
    await prisma.activityEntry.create({
      data: {
        accountId,
        type: activityType,
        content: `${activityLabel} triggered escalation: ${template.title}`,
        createdById: account.ownerId,
      },
    });
    created++;
  }
  return created;
}

/**
 * Indicator-grade trigger path: when an indicator is graded, fire any
 * PlaybookTask whose triggerKey matches that indicator's key AND whose
 * triggerValue matches the grade just recorded — most templates watch for Red
 * (an escalation), but a template can watch for Green instead (an expansion
 * signal, e.g. an Expansion Trigger Event grading Green). Called synchronously
 * right after a score is recorded (real-time for the one write path we control
 * today) and re-checked by the daily job as a backstop for any other writer (a
 * future automated source) that might bypass that action.
 */
export async function fireEventTriggeredTasks(accountId: string, indicatorId: string, value: ScoreValue) {
  if (value === "MISSING") return 0;

  const indicator = await prisma.indicatorDef.findUnique({ where: { id: indicatorId } });
  if (!indicator) return 0;

  return fireTasksForTriggerKey(accountId, indicator.key, indicator.label, "SCORE_CHANGE", value);
}

/**
 * "One grading cycle" event trigger: when an account's composite score falls
 * FALLING_SCORE_DROP or more between its two most recent snapshots, fires the
 * SCORE_FALLING named event. Only meaningful once at least two snapshots
 * exist, so it's a no-op on an account's first-ever recompute. Called from
 * the daily automation job, since "falls in one cycle" means the daily cycle,
 * not an intra-day manual re-score.
 */
export async function checkFallingScore(accountId: string): Promise<number> {
  const [latest, previous] = await prisma.healthSnapshot.findMany({
    where: { accountId },
    orderBy: { computedAt: "desc" },
    take: 2,
    select: { compositeScore: true },
  });
  if (!latest || !previous) return 0;
  if (previous.compositeScore - latest.compositeScore < FALLING_SCORE_DROP) return 0;

  return fireTasksForTriggerKey(accountId, "SCORE_FALLING", "Composite score fell 15+ points in one cycle");
}

/**
 * Backstop for the indicator-grade trigger path: re-checks every indicator
 * that has at least one PlaybookTask.triggerKey pointing at it, against this
 * account's current grade. fireEventTriggeredTasks is already idempotent
 * (skips if an open task from that template exists), so this is safe to run
 * on a schedule even though the same check also runs synchronously whenever
 * a score is recorded manually — it exists for any future writer that
 * bypasses that action (a direct automated write, for instance).
 */
async function runEventTriggerBackstop(accountId: string): Promise<number> {
  const triggerRows = await prisma.playbookTask.findMany({
    where: { triggerKey: { not: null } },
    select: { triggerKey: true },
    distinct: ["triggerKey"],
  });

  let created = 0;
  for (const { triggerKey } of triggerRows) {
    if (!triggerKey) continue;
    const indicator = await prisma.indicatorDef.findUnique({ where: { key: triggerKey } });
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
    triggersFired += await checkFallingScore(id);
  }

  return { accountsProcessed: accounts.length, tasksGenerated, triggersFired };
}
