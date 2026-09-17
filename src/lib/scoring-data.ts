import "server-only";
import { prisma } from "@/lib/prisma";
import { computeHealth, getDisplayTierKey, type HealthResult } from "@/lib/health-scoring";
import { deriveLifecycleStage, INELIGIBLE_INDICATOR_KEYS_BY_STAGE, type LifecycleStage } from "@/lib/lifecycle";
import type { Account, IndicatorDef, ScoreValue } from "@prisma/client";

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

type LifecycleInput = Pick<Account, "dropped" | "activeSearches" | "lastPlacementDate" | "createdAt">;

/**
 * Lifecycle stage depends on the computed tier, and eligibility (which
 * indicators are even in scope) depends on lifecycle stage — so this runs
 * computeHealth twice: once unfiltered to get a preliminary tier, then
 * again with stage-ineligible indicators forced to MISSING (reusing the
 * existing renormalization path, not a new weight dimension) for the real
 * result.
 */
function computeHealthWithLifecycle(
  indicators: Pick<IndicatorDef, "id" | "key" | "label">[],
  weightByIndicatorId: Map<string, number>,
  currentValueByIndicatorId: Map<string, ScoreValue>,
  tiers: { key: string; minScore: number }[],
  account: LifecycleInput
): { health: HealthResult; lifecycleStage: LifecycleStage } {
  const preliminary = computeHealth(indicators, weightByIndicatorId, currentValueByIndicatorId, tiers);
  const lifecycleStage = deriveLifecycleStage(account, preliminary.tierKey);

  const ineligibleKeys = new Set(INELIGIBLE_INDICATOR_KEYS_BY_STAGE[lifecycleStage] ?? []);
  if (ineligibleKeys.size === 0) {
    return { health: preliminary, lifecycleStage };
  }

  const filteredValues = new Map(currentValueByIndicatorId);
  for (const indicator of indicators) {
    if (ineligibleKeys.has(indicator.key)) filteredValues.set(indicator.id, "MISSING");
  }

  const health = computeHealth(indicators, weightByIndicatorId, filteredValues, tiers);
  return { health, lifecycleStage };
}

export type AccountHealth = HealthResult & { displayTierKey: string | null; lifecycleStage: LifecycleStage };

export async function computeHealthForAccounts(accountIds: string[]): Promise<Map<string, AccountHealth>> {
  const [indicators, tiers, scoresByAccount, accounts, allWeights] = await Promise.all([
    getActiveIndicators(),
    getTiers(),
    getLatestScoresForAccounts(accountIds),
    prisma.account.findMany({
      where: { id: { in: accountIds } },
      select: { id: true, dropped: true, segmentKey: true, activeSearches: true, lastPlacementDate: true, createdAt: true },
    }),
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
    const { health, lifecycleStage } = computeHealthWithLifecycle(
      indicators,
      weights,
      scores,
      tiers,
      account ?? { dropped: false, activeSearches: 0, lastPlacementDate: null, createdAt: new Date() }
    );
    result.set(accountId, {
      ...health,
      displayTierKey: getDisplayTierKey(account?.dropped ?? false, health.tierKey),
      lifecycleStage,
    });
  }

  return result;
}

export async function recomputeAndSnapshot(accountId: string) {
  const account = await prisma.account.findUniqueOrThrow({
    where: { id: accountId },
    select: { segmentKey: true, dropped: true, activeSearches: true, lastPlacementDate: true, createdAt: true },
  });

  const [indicators, tiers, scoresByAccount, weights] = await Promise.all([
    getActiveIndicators(),
    getTiers(),
    getLatestScoresForAccounts([accountId]),
    getWeightsForSegment(account.segmentKey),
  ]);

  const scores = scoresByAccount.get(accountId) ?? new Map();
  const { health } = computeHealthWithLifecycle(indicators, weights, scores, tiers, account);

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
