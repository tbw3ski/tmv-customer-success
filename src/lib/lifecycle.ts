import type { Account } from "@prisma/client";

export type LifecycleStage = "DROPPED" | "AT_RISK" | "ACTIVE_SEARCH" | "NEW" | "WARM_QUIET";

export const LIFECYCLE_STAGE_LABEL: Record<LifecycleStage, string> = {
  DROPPED: "Dropped",
  AT_RISK: "At Risk",
  ACTIVE_SEARCH: "Active Search",
  NEW: "New",
  WARM_QUIET: "Warm / Quiet",
};

const ACTIVE_SEARCH_PLACEMENT_WINDOW_DAYS = 45;
const NEW_ACCOUNT_WINDOW_DAYS = 60;
const AT_RISK_TIER_KEYS = new Set(["NEEDS_WORK", "BAD"]);

/**
 * Lifecycle stage is computed, not stored — it's derived from facts we
 * already have (health tier, placement recency, account age) rather than
 * being another field someone has to remember to update. It's used to filter
 * which indicators are even eligible for scoring right now (see
 * INDICATOR_ELIGIBILITY_BY_STAGE below), not to carry its own weight matrix.
 */
export function deriveLifecycleStage(
  account: Pick<Account, "dropped" | "activeSearches" | "lastPlacementDate" | "createdAt">,
  computedTierKey: string | null
): LifecycleStage {
  if (account.dropped) return "DROPPED";
  if (computedTierKey && AT_RISK_TIER_KEYS.has(computedTierKey)) return "AT_RISK";

  const daysSincePlacement = account.lastPlacementDate
    ? (Date.now() - account.lastPlacementDate.getTime()) / (24 * 60 * 60 * 1000)
    : Infinity;
  if (account.activeSearches > 0 || daysSincePlacement <= ACTIVE_SEARCH_PLACEMENT_WINDOW_DAYS) {
    return "ACTIVE_SEARCH";
  }

  const daysSinceCreated = (Date.now() - account.createdAt.getTime()) / (24 * 60 * 60 * 1000);
  if (daysSinceCreated <= NEW_ACCOUNT_WINDOW_DAYS && !account.lastPlacementDate) {
    return "NEW";
  }

  return "WARM_QUIET";
}

/**
 * Which indicator keys are in scope for scoring at each stage. Indicators
 * left out are forced to MISSING before computeHealth runs, so the existing
 * missing-data renormalization handles the rest — no new weight dimension.
 * Omitted keys are always eligible (e.g. AT_RISK intentionally has no
 * exclusions — that's exactly when you want full signal).
 */
export const INELIGIBLE_INDICATOR_KEYS_BY_STAGE: Partial<Record<LifecycleStage, string[]>> = {
  WARM_QUIET: ["DELIVERY_MOMENTUM", "LIVE_DEMAND"],
  NEW: ["CLIENT_ADVOCACY"],
};
