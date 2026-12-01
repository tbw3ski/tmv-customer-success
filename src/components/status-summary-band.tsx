import { Card } from "@/components/ui/card";
import { CORE_STATUS_ORDER, CORE_STATUS_LABEL, type CoreStatusKey } from "@/lib/dashboard-data";

const STATUS_BAR_CLASSES: Record<CoreStatusKey, string> = {
  ACTIVE: "bg-emerald-500",
  REVIEW: "bg-amber-500",
  DORMANT: "bg-slate-400",
  LOST: "bg-rose-500",
};

const STATUS_CAPTION: Record<CoreStatusKey, string> = {
  ACTIVE: "Being worked — has an owner, a next step, or both",
  REVIEW: "Flagged for a decision — escalation or manual hold",
  DORMANT: "Win-back candidates — no active next step",
  LOST: "Closed, reason on file",
};

/**
 * Status-only summary — counts and a distribution bar by the manual
 * Account.status field. Deliberately NOT the computed health score/tier:
 * no weighting, no segments, nothing calculated. See getCoreLoopStatusSummary.
 */
export function StatusSummaryBand({
  total,
  counts,
  activeDueThisWeek,
}: {
  total: number;
  counts: Map<CoreStatusKey, number>;
  activeDueThisWeek: number;
}) {
  const pct = (n: number) => (total > 0 ? (n / total) * 100 : 0);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <StatTile label="Clients tracked" value={total} caption="Across all five people" />
        {CORE_STATUS_ORDER.map((key) => (
          <StatTile
            key={key}
            label={CORE_STATUS_LABEL[key]}
            value={counts.get(key) ?? 0}
            caption={key === "ACTIVE" ? `${activeDueThisWeek} with a next step due this week` : STATUS_CAPTION[key]}
          />
        ))}
      </div>

      <Card className="p-4">
        <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
          Status distribution — counts only, the same four statuses as everywhere else in the app. No health score,
          no tier color, nothing computed.
        </p>
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          {CORE_STATUS_ORDER.map((key) => {
            const n = counts.get(key) ?? 0;
            if (n === 0) return null;
            return <div key={key} className={STATUS_BAR_CLASSES[key]} style={{ width: `${pct(n)}%` }} title={`${CORE_STATUS_LABEL[key]} — ${n}`} />;
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300">
          {CORE_STATUS_ORDER.map((key) => {
            const n = counts.get(key) ?? 0;
            return (
              <span key={key} className="inline-flex items-center gap-1.5">
                <i className={`inline-block h-2.5 w-2.5 rounded-full ${STATUS_BAR_CLASSES[key]}`} />
                {CORE_STATUS_LABEL[key]} — {n} ({Math.round(pct(n))}%)
              </span>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

function StatTile({ label, value, caption }: { label: string; value: number; caption: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="text-[10.5px] font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">{label}</div>
      <div className="font-display mt-2 text-[26px] leading-none font-semibold text-slate-900 dark:text-white">{value}</div>
      <div className="mt-1.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">{caption}</div>
    </div>
  );
}
