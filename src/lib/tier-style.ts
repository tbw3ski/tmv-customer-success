// Maps a HealthTierDef.color token (or the synthetic "DROPPED" tier) to Tailwind classes.
export const TIER_COLOR_CLASSES: Record<string, string> = {
  emerald: "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-900",
  green: "bg-green-100 text-green-800 border-green-200 dark:bg-green-950 dark:text-green-300 dark:border-green-900",
  amber: "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-900",
  red: "bg-red-100 text-red-800 border-red-200 dark:bg-red-950 dark:text-red-300 dark:border-red-900",
  slate: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
};

export function tierColorClasses(color: string | undefined) {
  return TIER_COLOR_CLASSES[color ?? "slate"] ?? TIER_COLOR_CLASSES.slate;
}

export const SCORE_VALUE_LABEL: Record<string, string> = {
  RED: "Red",
  YELLOW: "Yellow",
  GREEN: "Green",
  MISSING: "No data",
};

export const SCORE_VALUE_CLASSES: Record<string, string> = {
  RED: TIER_COLOR_CLASSES.red,
  YELLOW: TIER_COLOR_CLASSES.amber,
  GREEN: TIER_COLOR_CLASSES.green,
  MISSING: TIER_COLOR_CLASSES.slate,
};

// Solid hex tokens for the two chart contexts (stacked bars, score sparklines) where
// Tailwind's tinted badge classes above aren't precise enough. Only covers the four
// real HealthTierDef.color values — Dropped/Unscored are synthetic categories handled
// separately by the callers (both happen to share "slate" as their badge color).
export const TIER_COLOR_VAR: Record<string, string> = {
  emerald: "var(--tier-excellent)",
  green: "var(--tier-ok)",
  amber: "var(--tier-needs)",
  red: "var(--tier-bad)",
};

// Lifecycle stage is a distinct dimension from health tier (engagement recency vs.
// performance) — deliberately a different hue family so the two never read as the
// same signal. Var names come from the lc-* tokens in globals.css.
export const LIFECYCLE_COLOR_VAR: Record<string, string> = {
  NEW: "var(--lc-new)",
  ACTIVE_SEARCH: "var(--lc-active-search)",
  WARM_QUIET: "var(--lc-warm-quiet)",
  AT_RISK: "var(--lc-at-risk)",
  DROPPED: "var(--lc-dropped)",
};
