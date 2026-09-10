import "server-only";
import { prisma } from "@/lib/prisma";
import { computeHealthForAccounts } from "@/lib/scoring-data";
import { DROPPED_TIER_KEY } from "@/lib/health-scoring";

export async function getPortfolioOverview() {
  const [accounts, tiers, segments] = await Promise.all([
    prisma.account.findMany({
      include: { owner: true, sponsor: true, segment: true },
    }),
    prisma.healthTierDef.findMany({ orderBy: { minScore: "desc" } }),
    prisma.segmentDef.findMany({ orderBy: { sortOrder: "asc" } }),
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
  for (const account of accounts) {
    const key = healthByAccount.get(account.id)?.displayTierKey ?? "UNSCORED";
    tierCounts.set(key, (tierCounts.get(key) ?? 0) + 1);
  }

  const importantSegmentKeys = segments
    .filter((s) => s.sortOrder <= 1) // High + Medium, ranked by sortOrder ascending
    .map((s) => s.key);

  const highValueGreen = accounts.filter((account) => {
    const tierKey = healthByAccount.get(account.id)?.displayTierKey;
    const tier = tiers.find((t) => t.key === tierKey);
    return importantSegmentKeys.includes(account.segmentKey) && tier && tier.minScore >= 0.7;
  });

  const importantAtRisk = accounts.filter((account) => {
    const tierKey = healthByAccount.get(account.id)?.displayTierKey;
    if (tierKey === DROPPED_TIER_KEY) return importantSegmentKeys.includes(account.segmentKey);
    const tier = tiers.find((t) => t.key === tierKey);
    return importantSegmentKeys.includes(account.segmentKey) && tier && tier.minScore < 0.7;
  });

  return {
    accountCount: accounts.length,
    totalRevenue,
    tiers,
    tierCounts,
    overdueCount,
    dueSoonCount,
    highValueGreen: highValueGreen.map((a) => ({ account: a, health: healthByAccount.get(a.id) })),
    importantAtRisk: importantAtRisk.map((a) => ({ account: a, health: healthByAccount.get(a.id) })),
  };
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
