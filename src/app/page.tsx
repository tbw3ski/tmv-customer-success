import { requireUser } from "@/lib/auth-helpers";
import {
  getPortfolioOverview,
  getOverdueAndUpcomingTasks,
  getOpenExpansionOpportunities,
  getPriorityQueue,
  LIFECYCLE_STAGE_ORDER,
  LIFECYCLE_STAGE_LABEL,
} from "@/lib/dashboard-data";
import { Card, CardHeader, CardBody } from "@/components/ui/card";
import { PriorityQueue } from "@/components/priority-queue";
import { PendingSignals } from "@/components/pending-signals";
import { getPendingSignals, getPendingSignalFormOptions } from "@/lib/pending-signals-data";
import { getCoreLoopStatusSummary } from "@/lib/dashboard-data";
import { StatusSummaryBand } from "@/components/status-summary-band";
import { TIER_COLOR_VAR, LIFECYCLE_COLOR_VAR } from "@/lib/tier-style";
import { DROPPED_TIER_KEY } from "@/lib/health-scoring";
import Link from "next/link";
import { formatDistanceToNow } from "date-fns";

function currency(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

function KpiTile({ label, value, caption }: { label: string; value: React.ReactNode; caption?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="text-[10.5px] font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">{label}</div>
      <div className="font-display mt-2 text-[26px] leading-none font-semibold text-slate-900 dark:text-white">{value}</div>
      {caption && <div className="mt-1.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">{caption}</div>}
    </div>
  );
}

export default async function DashboardPage() {
  await requireUser();
  const [overview, tasks, openExpansions, priorityQueue, pendingSignals, signalFormOptions, statusSummary] = await Promise.all([
    getPortfolioOverview(),
    getOverdueAndUpcomingTasks(),
    getOpenExpansionOpportunities(),
    getPriorityQueue(),
    getPendingSignals(),
    getPendingSignalFormOptions(),
    getCoreLoopStatusSummary(),
  ]);

  const droppedCount = overview.tierCounts.get(DROPPED_TIER_KEY) ?? 0;
  const unscoredCount = overview.tierCounts.get("UNSCORED") ?? 0;
  const atRiskCount = overview.tiers
    .filter((t) => t.key === "NEEDS_WORK" || t.key === "BAD")
    .reduce((sum, t) => sum + (overview.tierCounts.get(t.key) ?? 0), 0);

  const tierSegments = [
    ...overview.tiers.map((t) => ({ key: t.key, label: t.label, count: overview.tierCounts.get(t.key) ?? 0, color: TIER_COLOR_VAR[t.color] ?? "var(--tier-unscored)" })),
    { key: DROPPED_TIER_KEY, label: "Dropped", count: droppedCount, color: "var(--tier-dropped)" },
    { key: "UNSCORED", label: "Unscored", count: unscoredCount, color: "var(--tier-unscored)" },
  ].filter((s) => s.count > 0);
  const tierTotal = tierSegments.reduce((sum, s) => sum + s.count, 0) || 1;

  const lifecycleSegments = LIFECYCLE_STAGE_ORDER.map((stage) => ({
    key: stage,
    label: LIFECYCLE_STAGE_LABEL[stage],
    count: overview.lifecycleCounts.get(stage) ?? 0,
    color: LIFECYCLE_COLOR_VAR[stage],
  })).filter((s) => s.count > 0);
  const lifecycleTotal = lifecycleSegments.reduce((sum, s) => sum + s.count, 0) || 1;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <div>
        <p className="text-[11.5px] font-semibold tracking-[0.12em] text-brand-gold-light uppercase dark:text-brand-gold">Portfolio Command View</p>
        <h1 className="font-display mt-1 text-4xl text-brand-navy dark:text-white">The Book</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-500 dark:text-slate-400">
          Every client, one owner, one lifecycle stage, one next play. Ranked by where the next hour of account work returns the most — not
          alphabetically.
        </p>
      </div>

      <div>
        <h2 className="font-display mb-2 text-sm font-semibold tracking-wide text-slate-900 uppercase dark:text-slate-100">
          Summary — status only, no score
        </h2>
        <StatusSummaryBand total={statusSummary.total} counts={statusSummary.counts} activeDueThisWeek={statusSummary.activeDueThisWeek} />
      </div>

      <PendingSignals signals={pendingSignals} options={signalFormOptions} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <KpiTile label="Clients" value={overview.accountCount} />
        <KpiTile label="TTM Revenue" value={currency(overview.totalRevenue)} />
        <KpiTile label="Revenue at Risk" value={currency(Math.round(overview.revenueAtRisk))} caption="Needs Work + Bad, weighted by score" />
        <KpiTile label="Mean Score" value={overview.meanScore ?? "—"} caption="Excludes dropped relationships" />
        <KpiTile label="Needs Work / Bad" value={atRiskCount} caption={`${overview.overdueCount} tasks overdue`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <h2 className="text-xs font-semibold tracking-wide text-slate-900 uppercase dark:text-slate-100">Health Distribution</h2>
            <p className="text-[11px] text-slate-400">Performance tier — Excellent ≥ 90, OK ≥ 65, Needs Work ≥ 40</p>
          </CardHeader>
          <CardBody>
            <div className="flex h-7 overflow-hidden rounded-md">
              {tierSegments.map((s) => (
                <div
                  key={s.key}
                  className="flex items-center justify-center font-mono text-[11px] font-semibold text-white"
                  style={{ width: `${(s.count / tierTotal) * 100}%`, background: s.color }}
                >
                  {s.count}
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
              {tierSegments.map((s) => (
                <div key={s.key} className="flex items-center gap-1.5 text-[12px] text-slate-500 dark:text-slate-400">
                  <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />
                  {s.label} — {s.count}
                </div>
              ))}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-xs font-semibold tracking-wide text-slate-900 uppercase dark:text-slate-100">Lifecycle Mix</h2>
            <p className="text-[11px] text-slate-400">Computed, not stored — see src/lib/lifecycle.ts</p>
          </CardHeader>
          <CardBody>
            <div className="flex h-7 overflow-hidden rounded-md">
              {lifecycleSegments.map((s) => (
                <div
                  key={s.key}
                  className="flex items-center justify-center font-mono text-[11px] font-semibold text-white"
                  style={{ width: `${(s.count / lifecycleTotal) * 100}%`, background: s.color }}
                >
                  {s.count}
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
              {lifecycleSegments.map((s) => (
                <div key={s.key} className="flex items-center gap-1.5 text-[12px] text-slate-500 dark:text-slate-400">
                  <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />
                  {s.label} — {s.count}
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      </div>

      <PriorityQueue atRisk={priorityQueue} expansion={openExpansions} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <h2 className="text-xs font-semibold tracking-wide text-slate-900 uppercase dark:text-slate-100">Overdue Tasks</h2>
          </CardHeader>
          <CardBody className="space-y-2">
            {tasks.overdue.length === 0 && <p className="text-sm text-slate-500">Nothing overdue.</p>}
            {tasks.overdue.map((task) => (
              <Link key={task.id} href={`/accounts/${task.accountId}`} className="block rounded-md px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium">{task.title}</span>
                  <span className="text-xs text-red-600">{formatDistanceToNow(task.dueDate, { addSuffix: true })}</span>
                </div>
                <div className="text-xs text-slate-500">
                  {task.account.name} · {task.owner.name}
                </div>
              </Link>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-xs font-semibold tracking-wide text-slate-900 uppercase dark:text-slate-100">Upcoming (Next 7 Days)</h2>
          </CardHeader>
          <CardBody className="space-y-2">
            {tasks.upcoming.length === 0 && <p className="text-sm text-slate-500">Nothing due soon.</p>}
            {tasks.upcoming.map((task) => (
              <Link key={task.id} href={`/accounts/${task.accountId}`} className="block rounded-md px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium">{task.title}</span>
                  <span className="text-xs text-slate-500">{formatDistanceToNow(task.dueDate, { addSuffix: true })}</span>
                </div>
                <div className="text-xs text-slate-500">
                  {task.account.name} · {task.owner.name}
                </div>
              </Link>
            ))}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
