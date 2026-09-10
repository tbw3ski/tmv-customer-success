import "server-only";
import { prisma } from "@/lib/prisma";
import { computeHealth, getDisplayTierKey, type HealthResult } from "@/lib/health-scoring";
import type { ScoreValue } from "@prisma/client";

export async function getActiveIndicators() {
  return prisma.indicatorDef.findMany({
    where: { active: true },
    orderBy: { sortOrder: "asc" },
  });
}

export async function getTiers() {
  return prisma.healthTierDef.findMany({ orderBy: { minScore: "desc" } });
}

/** Latest score per (account, indicator), using Postgres DISTINCT ON via Prisma's `distinct`. */
export async function getLatestScoresForAccounts(accountIds: string[]) {
  const rows = await prisma.indicatorScore.findMany({
    where: { accountId: { in: accountIds } },
    orderBy: [{ accountId: "asc" }, { indicatorId: "asc" }, { scoredAt: "desc" }],
    distinct: ["accountId", "indicatorId"],
  });

  const byAccount = new Map<string, Map<string, ScoreValue>>();
  for (const row of rows) {
    if (!byAccount.has(row.accountId)) byAccount.set(row.accountId, new Map());
    byAccount.get(row.accountId)!.set(row.indicatorId, row.value);
  }
  return byAccount;
}

export type AccountHealth = HealthResult & { displayTierKey: string | null };

export async function computeHealthForAccounts(accountIds: string[]): Promise<Map<string, AccountHealth>> {
  const [indicators, tiers, scoresByAccount, accounts] = await Promise.all([
    getActiveIndicators(),
    getTiers(),
    getLatestScoresForAccounts(accountIds),
    prisma.account.findMany({ where: { id: { in: accountIds } }, select: { id: true, dropped: true } }),
  ]);

  const droppedById = new Map(accounts.map((a) => [a.id, a.dropped]));
  const result = new Map<string, AccountHealth>();

  for (const accountId of accountIds) {
    const scores = scoresByAccount.get(accountId) ?? new Map();
    const health = computeHealth(indicators, scores, tiers);
    result.set(accountId, {
      ...health,
      displayTierKey: getDisplayTierKey(droppedById.get(accountId) ?? false, health.tierKey),
    });
  }

  return result;
}

export async function recomputeAndSnapshot(accountId: string) {
  const [indicators, tiers, scoresByAccount] = await Promise.all([
    getActiveIndicators(),
    getTiers(),
    getLatestScoresForAccounts([accountId]),
  ]);

  const scores = scoresByAccount.get(accountId) ?? new Map();
  const health = computeHealth(indicators, scores, tiers);

  if (health.compositeScore !== null && health.tierKey !== null) {
    await prisma.healthSnapshot.create({
      data: {
        accountId,
        compositeScore: health.compositeScore,
        tierKey: health.tierKey,
        breakdown: health.breakdown,
      },
    });
  }

  return health;
}
