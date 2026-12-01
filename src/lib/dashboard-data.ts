import "server-only";
import { prisma } from "@/lib/prisma";
import { computeHealthForAccounts } from "@/lib/scoring-data";
import { getEarliestOpenTaskByAccount } from "@/lib/accounts-data";
import { LIFECYCLE_STAGE_LABEL, type LifecycleStage } from "@/lib/lifecycle";

const AT_RISK_TIER_KEYS = new Set(["NEEDS_WORK", "BAD"]);

export async function getPortfolioOverview() {
  const [accounts, tiers] = await Promise.all([
    prisma.account.findMany({
      include: { owner: true, sponsor: true, segment: true },
    }),
    prisma.healthTierDef.findMany({ orderBy: { minScore: "desc" } }),
  ]);

  const healthByAccount = await computeHealthForAccounts(accounts.map((a) => a.id));

  const now = new Date();
  const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const [overdueCount, dueSoonCount] = await Promise.all([
    prisma.task.count({ where: { status: "OPEN", dueDate: { lt: now } } }),
    prisma.task.count({ where: { status: "OPEN", dueDate: { gte: now, lte: in7Days } } }),
  ]);

  const totalRevenue = accounts.reduce((sum, a) => sum + a.ttmRevenue, 0);

  const tierCounts = new Map<string, number>();
  const lifecycleCounts = new Map<LifecycleStage, number>();
  let scoredCount = 0;
  let scoredSum = 0;
  let revenueAtRisk = 0;

  for (const account of accounts) {
    const health = healthByAccount.get(account.id);
    const key = health?.displayTierKey ?? "UNSCORED";
    tierCounts.set(key, (tierCounts.get(key) ?? 0) + 1);

    if (health?.lifecycleStage) {
      lifecycleCounts.set(health.lifecycleStage, (lifecycleCounts.get(health.lifecycleStage) ?? 0) + 1);
    }

    if (health?.compositeScore != null && !account.dropped) {
      scoredCount++;
      scoredSum += health.compositeScore;
      if (health.tierKey && AT_RISK_TIER_KEYS.has(health.tierKey)) {
        revenueAtRisk += account.ttmRevenue * (1 - health.compositeScore);
      }
    }
  }

  const meanScore = scoredCount > 0 ? Math.round((scoredSum / scoredCount) * 100) : null;

  return {
    accountCount: accounts.length,
    totalRevenue,
    tiers,
    tierCounts,
    lifecycleCounts,
    meanScore,
    revenueAtRisk,
    overdueCount,
    dueSoonCount,
  };
}

export const LIFECYCLE_STAGE_ORDER: LifecycleStage[] = ["NEW", "ACTIVE_SEARCH", "WARM_QUIET", "AT_RISK", "DROPPED"];
export { LIFECYCLE_STAGE_LABEL };

export type CoreStatusKey = "ACTIVE" | "DORMANT" | "REVIEW" | "LOST";

export const CORE_STATUS_ORDER: CoreStatusKey[] = ["ACTIVE", "REVIEW", "DORMANT", "LOST"];
export const CORE_STATUS_LABEL: Record<CoreStatusKey, string> = {
  ACTIVE: "Active",
  REVIEW: "Review",
  DORMANT: "Dormant",
  LOST: "Lost",
};

/**
 * Status-only summary — counts by Account.status (the manual core-loop field),
 * deliberately not the computed health score/tier. This is what the
 * dashboard's top-of-page summary band reads: "how many are active, how many
 * are dormant," nothing weighted or scored.
 */
export async function getCoreLoopStatusSummary() {
  const grouped = await prisma.account.groupBy({ by: ["status"], _count: { _all: true } });
  const counts = new Map<CoreStatusKey, number>(CORE_STATUS_ORDER.map((k) => [k, 0]));
  let total = 0;
  for (const row of grouped) {
    counts.set(row.status as CoreStatusKey, row._count._all);
    total += row._count._all;
  }

  const now = new Date();
  const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const activeDueThisWeek = await prisma.task.count({
    where: {
      status: "OPEN",
      dueDate: { gte: now, lte: in7Days },
      account: { status: "ACTIVE" },
    },
  });

  return { total, counts, activeDueThisWeek };
}

/** Composite-score delta (0-100 scale) between an account's two most recent snapshots, when both exist. */
async function getRecentScoreDeltas(accountIds: string[]): Promise<Map<string, number>> {
  if (accountIds.length === 0) return new Map();
  const snapshots = await prisma.healthSnapshot.findMany({
    where: { accountId: { in: accountIds } },
    orderBy: [{ accountId: "asc" }, { computedAt: "desc" }],
    select: { accountId: true, compositeScore: true, computedAt: true },
  });

  const byAccount = new Map<string, typeof snapshots>();
  for (const snapshot of snapshots) {
    if (!byAccount.has(snapshot.accountId)) byAccount.set(snapshot.accountId, []);
    byAccount.get(snapshot.accountId)!.push(snapshot);
  }

  const deltas = new Map<string, number>();
  for (const [accountId, list] of byAccount) {
    if (list.length >= 2) {
      deltas.set(accountId, Math.round((list[0].compositeScore - list[1].compositeScore) * 100));
    }
  }
  return deltas;
}

export type PriorityQueueRow = {
  accountId: string;
  accountName: string;
  segmentLabel: string;
  ownerName: string;
  tierKey: string | null;
  tierLabel: string;
  tierColor: string;
  score: number | null;
  trend: number | null;
  revenueAtRisk: number;
  lifecycleStage: LifecycleStage;
  nextPlay: string | null;
  nextPlayTaskId: string | null;
  draftContent: string | null;
  nudgeSentAt: Date | null;
  championDeparted: boolean;
};

/**
 * The daily worklist: Needs Work / Bad accounts ranked by dollars exposed
 * rather than by score — a Yellow $300K account can outrank a Red $60K one.
 */
export async function getPriorityQueue(limit = 12): Promise<PriorityQueueRow[]> {
  const accounts = await prisma.account.findMany({
    where: { dropped: false },
    include: { owner: true, segment: true },
  });

  const [healthByAccount, tiers, nextActionByAccount] = await Promise.all([
    computeHealthForAccounts(accounts.map((a) => a.id)),
    prisma.healthTierDef.findMany(),
    getEarliestOpenTaskByAccount(accounts.map((a) => a.id)),
  ]);

  const atRisk = accounts.filter((a) => {
    const tierKey = healthByAccount.get(a.id)?.tierKey;
    return tierKey ? AT_RISK_TIER_KEYS.has(tierKey) : false;
  });

  const [trendByAccount, departedChampions] = await Promise.all([
    getRecentScoreDeltas(atRisk.map((a) => a.id)),
    prisma.contact.findMany({
      where: { accountId: { in: atRisk.map((a) => a.id) }, roleType: "CHAMPION", departed: true },
      select: { accountId: true },
    }),
  ]);
  const departedChampionAccountIds = new Set(departedChampions.map((c) => c.accountId));

  const rows: PriorityQueueRow[] = atRisk.map((account) => {
    const health = healthByAccount.get(account.id)!;
    const tier = tiers.find((t) => t.key === health.tierKey);
    const revenueAtRisk = health.compositeScore != null ? account.ttmRevenue * (1 - health.compositeScore) : account.ttmRevenue;
    const nextAction = nextActionByAccount.get(account.id);
    return {
      accountId: account.id,
      accountName: account.name,
      segmentLabel: account.segment.label,
      ownerName: account.owner.name,
      tierKey: health.tierKey,
      tierLabel: tier?.label ?? "Unscored",
      tierColor: tier?.color ?? "slate",
      score: health.compositeScore != null ? Math.round(health.compositeScore * 100) : null,
      trend: trendByAccount.get(account.id) ?? null,
      revenueAtRisk,
      lifecycleStage: health.lifecycleStage,
      nextPlay: nextAction?.title ?? null,
      nextPlayTaskId: nextAction?.id ?? null,
      draftContent: nextAction?.draftContent ?? null,
      nudgeSentAt: nextAction?.nudgeSentAt ?? null,
      championDeparted: departedChampionAccountIds.has(account.id),
    };
  });

  return rows.sort((a, b) => b.revenueAtRisk - a.revenueAtRisk).slice(0, limit);
}

const LIKELIHOOD_RANK = { HIGH: 0, MEDIUM: 1, LOW: 2 };

export async function getOpenExpansionOpportunities() {
  const opportunities = await prisma.expansionOpportunity.findMany({
    where: { status: "OPEN" },
    include: { account: { include: { segment: true } }, createdBy: true },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  return opportunities.sort((a, b) => LIKELIHOOD_RANK[a.likelihood] - LIKELIHOOD_RANK[b.likelihood]);
}

export async function getOverdueAndUpcomingTasks() {
  const now = new Date();
  const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const [overdue, upcoming] = await Promise.all([
    prisma.task.findMany({
      where: { status: "OPEN", dueDate: { lt: now } },
      include: { account: true, owner: true },
      orderBy: { dueDate: "asc" },
      take: 20,
    }),
    prisma.task.findMany({
      where: { status: "OPEN", dueDate: { gte: now, lte: in7Days } },
      include: { account: true, owner: true },
      orderBy: { dueDate: "asc" },
      take: 20,
    }),
  ]);

  return { overdue, upcoming };
}
