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

/** Weight lookup for a single segment: indicatorId -> weight. */
export async function getWeightsForSegment(segmentKey: string): Promise<Map<string, number>> {
  const rows = await prisma.indicatorWeight.findMany({ where: { segmentKey } });
  return new Map(rows.map((r) => [r.indicatorId, r.weight]));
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
  const [indicators, tiers, scoresByAccount, accounts, allWeights] = await Promise.all([
    getActiveIndicators(),
    getTiers(),
    getLatestScoresForAccounts(accountIds),
    prisma.account.findMany({ where: { id: { in: accountIds } }, select: { id: true, dropped: true, segmentKey: true } }),
    prisma.indicatorWeight.findMany(),
  ]);

  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const weightsBySegment = new Map<string, Map<string, number>>();
  for (const w of allWeights) {
    if (!weightsBySegment.has(w.segmentKey)) weightsBySegment.set(w.segmentKey, new Map());
    weightsBySegment.get(w.segmentKey)!.set(w.indicatorId, w.weight);
  }

  const result = new Map<string, AccountHealth>();

  for (const accountId of accountIds) {
    const account = accountById.get(accountId);
    const scores = scoresByAccount.get(accountId) ?? new Map();
    const weights = (account && weightsBySegment.get(account.segmentKey)) ?? new Map();
    const health = computeHealth(indicators, weights, scores, tiers);
    result.set(accountId, {
      ...health,
      displayTierKey: getDisplayTierKey(account?.dropped ?? false, health.tierKey),
    });
  }

  return result;
}

export async function recomputeAndSnapshot(accountId: string) {
  const account = await prisma.account.findUniqueOrThrow({ where: { id: accountId }, select: { segmentKey: true } });

  const [indicators, tiers, scoresByAccount, weights] = await Promise.all([
    getActiveIndicators(),
    getTiers(),
    getLatestScoresForAccounts([accountId]),
    getWeightsForSegment(account.segmentKey),
  ]);

  const scores = scoresByAccount.get(accountId) ?? new Map();
  const health = computeHealth(indicators, weights, scores, tiers);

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
