import "server-only";
import { prisma } from "@/lib/prisma";
import { computeHealthForAccounts } from "@/lib/scoring-data";
import type { LifecycleStage } from "@/lib/lifecycle";

const CADENCE_LABEL: Record<string, string> = {
  post_placement_90d: "Post-placement",
  quarterly: "Quarterly",
  semiannual: "Semiannual",
  annual: "Annual",
  on_trigger: "On trigger",
};

export function cadenceLabel(cadence: string) {
  return CADENCE_LABEL[cadence] ?? cadence.replace(/_/g, " ");
}

// Our real tier system (Excellent/OK/Needs Work/Bad) splits what Matt's 3-band
// intervention model called "Green" into two tiers — Excellent and OK share the
// same play per segment, so they're deduped into one card whose client count sums both.
const GREEN_TIER_KEYS = new Set(["EXCELLENT", "OK"]);
const TIER_DISPLAY_ORDER = ["BAD", "NEEDS_WORK", "EXCELLENT", "OK"];

/**
 * Everything needed to render the "Playbooks" operate view: segment cadence,
 * the segment×tier intervention matrix (grouped by segment, tier-only plays
 * grouped under "All Segments"), lifecycle plays, and a flattened event-trigger
 * table — all backed by real Playbook/PlaybookTask rows and live account counts.
 */
export async function getPlaybooksOverview() {
  const [playbooks, accounts, indicators, segments] = await Promise.all([
    prisma.playbook.findMany({
      include: { tasks: { orderBy: { sortOrder: "asc" } }, segment: true, tier: true },
    }),
    prisma.account.findMany({ where: { dropped: false }, select: { id: true, segmentKey: true } }),
    prisma.indicatorDef.findMany({ select: { key: true, label: true } }),
    prisma.segmentDef.findMany({ orderBy: { sortOrder: "asc" } }),
  ]);

  const healthByAccount = await computeHealthForAccounts(accounts.map((a) => a.id));
  const indicatorLabelByKey = new Map(indicators.map((i) => [i.key, i.label]));

  const segmentCounts = new Map<string, number>();
  const lifecycleCounts = new Map<LifecycleStage, number>();
  const segmentTierCounts = new Map<string, Map<string, number>>();

  for (const account of accounts) {
    segmentCounts.set(account.segmentKey, (segmentCounts.get(account.segmentKey) ?? 0) + 1);
    const health = healthByAccount.get(account.id);
    if (health?.lifecycleStage) lifecycleCounts.set(health.lifecycleStage, (lifecycleCounts.get(health.lifecycleStage) ?? 0) + 1);
    if (health?.tierKey) {
      if (!segmentTierCounts.has(account.segmentKey)) segmentTierCounts.set(account.segmentKey, new Map());
      const bucket = segmentTierCounts.get(account.segmentKey)!;
      bucket.set(health.tierKey, (bucket.get(health.tierKey) ?? 0) + 1);
    }
  }

  function countFor(segmentKey: string | null, tierKey: string): number {
    if (!segmentKey) {
      let total = 0;
      for (const bucket of segmentTierCounts.values()) total += bucket.get(tierKey) ?? 0;
      return total;
    }
    return segmentTierCounts.get(segmentKey)?.get(tierKey) ?? 0;
  }

  const segmentPlaybooks = playbooks.filter((p) => p.segmentKey && !p.tierKey && !p.lifecycleStage);
  const lifecyclePlaybooks = playbooks.filter((p) => p.lifecycleStage);
  const tierScoped = playbooks.filter((p) => p.tierKey);

  const bySegmentKey = new Map<string | null, typeof tierScoped>();
  for (const p of tierScoped) {
    const key = p.segmentKey ?? null;
    if (!bySegmentKey.has(key)) bySegmentKey.set(key, []);
    bySegmentKey.get(key)!.push(p);
  }

  const tierGroups = [...bySegmentKey.entries()]
    .map(([segmentKey, plays]) => {
      const seenTitles = new Set<string>();
      const dedupedPlays = [];
      for (const p of plays) {
        if (seenTitles.has(p.title)) continue;
        seenTitles.add(p.title);
        const isGreen = GREEN_TIER_KEYS.has(p.tierKey!);
        const clientCount = isGreen ? countFor(segmentKey, "EXCELLENT") + countFor(segmentKey, "OK") : countFor(segmentKey, p.tierKey!);
        const band: "BAD" | "NEEDS_WORK" | "GREEN" = isGreen ? "GREEN" : (p.tierKey as "BAD" | "NEEDS_WORK");
        dedupedPlays.push({ ...p, clientCount, band });
      }
      dedupedPlays.sort((a, b) => TIER_DISPLAY_ORDER.indexOf(a.tierKey!) - TIER_DISPLAY_ORDER.indexOf(b.tierKey!));
      const segment = segmentKey ? segments.find((s) => s.key === segmentKey) : null;
      return { segmentKey, segmentLabel: segment?.label ?? "All Segments", sortOrder: segment?.sortOrder ?? -1, plays: dedupedPlays };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);

  // Named system events aren't indicator grades — describe each by hand.
  const NAMED_EVENT_LABEL: Record<string, string> = {
    CHAMPION_DEPARTED: "Champion contact departs",
    SCORE_FALLING: "Composite score falls 15+ points in one cycle",
  };

  const triggeredTasks = playbooks
    .flatMap((p) => p.tasks.filter((t) => t.triggerKey).map((t) => ({ ...t, playbookTitle: p.title })))
    .map((t) => {
      const indicatorLabel = indicatorLabelByKey.get(t.triggerKey!);
      const signalLabel = indicatorLabel ? `${indicatorLabel} grades ${t.triggerValue}` : (NAMED_EVENT_LABEL[t.triggerKey!] ?? t.triggerKey!);
      return { ...t, signalLabel };
    })
    // A placement closing already fires generatePostPlacementTasks (see
    // src/lib/playbook-automation.ts) via a distinct code path keyed off
    // Account.lastPlacementDate — not a PlaybookTask.triggerKey — so it has no
    // real row to include above. Documented here so the table stays complete.
    .concat([
      {
        id: "synthetic-placement-closes",
        title: "Start the post-placement cadence",
        description: null,
        cadence: "post_placement_90d",
        offsetDays: 0,
        triggerKey: "PLACEMENT_CLOSES",
        triggerValue: "GREEN",
        sortOrder: 0,
        playbookId: "",
        requiresOutreachDraft: false,
        playbookTitle: "Segment cadence (post-placement tasks)",
        signalLabel: "Placement closes",
      },
    ]);

  return { segmentPlaybooks, tierGroups, lifecyclePlaybooks, triggeredTasks, segmentCounts, lifecycleCounts };
}
