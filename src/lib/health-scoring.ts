import type { IndicatorDef, HealthTierDef, ScoreValue } from "@prisma/client";

// Matches the point convention already in use in TMV's scoring spreadsheet:
// each indicator's R/Y/G value maps to a point out of 3, not 0/0.5/1.
const SCORE_POINTS: Record<Exclude<ScoreValue, "MISSING">, number> = {
  RED: 1 / 3,
  YELLOW: 2 / 3,
  GREEN: 1,
};

export type IndicatorBreakdownEntry = {
  indicatorId: string;
  indicatorKey: string;
  indicatorLabel: string;
  value: ScoreValue;
  originalWeight: number;
  renormalizedWeight: number | null;
  contribution: number | null;
};

export type HealthBreakdown = {
  indicators: IndicatorBreakdownEntry[];
  missingIndicatorLabels: string[];
};

export type HealthResult = {
  compositeScore: number | null;
  tierKey: string | null;
  breakdown: HealthBreakdown;
};

/**
 * Pure scoring function: given an account's current per-indicator values and
 * the active configuration, compute a composite score, the resulting tier,
 * and a breakdown explaining why. Indicators with no score or a MISSING
 * value are excluded, and the remaining active indicators' weights are
 * renormalized to sum to 1 (this is what "mark as missing/uncertain" means
 * in practice — it doesn't silently count against the account).
 */
export function computeHealth(
  activeIndicators: Pick<IndicatorDef, "id" | "key" | "label" | "weight">[],
  currentValueByIndicatorId: Map<string, ScoreValue>,
  tiers: Pick<HealthTierDef, "key" | "minScore">[]
): HealthResult {
  const present = activeIndicators.filter((indicator) => {
    const value = currentValueByIndicatorId.get(indicator.id);
    return value !== undefined && value !== "MISSING";
  });

  const presentWeightSum = present.reduce((sum, i) => sum + i.weight, 0);

  const missingIndicatorLabels = activeIndicators
    .filter((i) => !present.includes(i))
    .map((i) => i.label);

  const indicatorEntries: IndicatorBreakdownEntry[] = activeIndicators.map((indicator) => {
    const value = currentValueByIndicatorId.get(indicator.id) ?? "MISSING";
    const isPresent = value !== "MISSING";
    const renormalizedWeight = isPresent && presentWeightSum > 0 ? indicator.weight / presentWeightSum : null;
    const contribution =
      isPresent && renormalizedWeight !== null ? renormalizedWeight * SCORE_POINTS[value as "RED" | "YELLOW" | "GREEN"] : null;

    return {
      indicatorId: indicator.id,
      indicatorKey: indicator.key,
      indicatorLabel: indicator.label,
      value,
      originalWeight: indicator.weight,
      renormalizedWeight,
      contribution,
    };
  });

  if (present.length === 0 || presentWeightSum === 0) {
    return {
      compositeScore: null,
      tierKey: null,
      breakdown: { indicators: indicatorEntries, missingIndicatorLabels },
    };
  }

  const compositeScore = indicatorEntries.reduce((sum, e) => sum + (e.contribution ?? 0), 0);

  const sortedTiers = [...tiers].sort((a, b) => b.minScore - a.minScore);
  const tier = sortedTiers.find((t) => compositeScore >= t.minScore);

  return {
    compositeScore,
    tierKey: tier?.key ?? sortedTiers[sortedTiers.length - 1]?.key ?? null,
    breakdown: { indicators: indicatorEntries, missingIndicatorLabels },
  };
}

export const DROPPED_TIER_KEY = "DROPPED";

/** Account.dropped is a manual override, not a threshold-derived tier — it always wins. */
export function getDisplayTierKey(dropped: boolean, computedTierKey: string | null): string | null {
  return dropped ? DROPPED_TIER_KEY : computedTierKey;
}
