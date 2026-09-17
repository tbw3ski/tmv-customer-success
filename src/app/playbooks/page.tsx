import { requireUser } from "@/lib/auth-helpers";
import { getPlaybooksOverview, cadenceLabel } from "@/lib/playbooks-data";
import { tierColorClasses, LIFECYCLE_COLOR_VAR } from "@/lib/tier-style";
import { LIFECYCLE_STAGE_LABEL } from "@/lib/lifecycle";

function PlayList({ tasks }: { tasks: { id: string; title: string; description: string | null; cadence: string; offsetDays: number | null }[] }) {
  return (
    <ol className="space-y-2.5 text-sm">
      {tasks.map((task, i) => (
        <li key={task.id} className="flex gap-2.5">
          <span className="font-mono text-xs text-slate-400">{i + 1}.</span>
          <div>
            <span className="font-medium text-slate-800 dark:text-slate-100">{task.title}</span>
            {task.description && <span className="text-slate-500 dark:text-slate-400"> — {task.description}</span>}
            <div className="mt-0.5 text-[11px] text-slate-400">
              {cadenceLabel(task.cadence)}
              {task.offsetDays != null && <> · +{task.offsetDays}d</>}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

function firstActionCaption(tasks: { offsetDays: number | null }[]) {
  const offsets = tasks.map((t) => t.offsetDays).filter((d): d is number => d != null);
  if (offsets.length === 0) return null;
  return `First action due within ${Math.min(...offsets)} days`;
}

const BAND_LABEL: Record<"BAD" | "NEEDS_WORK" | "GREEN", string> = { BAD: "RED", NEEDS_WORK: "YELLOW", GREEN: "GREEN" };
const BAND_COLOR: Record<"BAD" | "NEEDS_WORK" | "GREEN", string> = { BAD: "red", NEEDS_WORK: "amber", GREEN: "emerald" };

function clientCountLabel(n: number) {
  return `${n} client${n === 1 ? "" : "s"}`;
}

export default async function PlaybooksPage() {
  await requireUser();
  const overview = await getPlaybooksOverview();

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-6">
      <div>
        <p className="text-[11.5px] font-semibold tracking-[0.12em] text-brand-gold-light uppercase dark:text-brand-gold">What We Do About It</p>
        <h1 className="font-display mt-1 text-4xl text-brand-navy dark:text-white">Playbooks</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-500 dark:text-slate-400">
          Three layers of action: the segment cadence that runs regardless of score, tier interventions triggered by health, and lifecycle
          plays for where an account sits in its relationship with TMV — plus the event triggers that fire the moment a signal lands,
          independent of the daily cycle.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-xs font-semibold tracking-wide text-slate-900 uppercase dark:text-slate-100">Segment Cadence</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">Runs on every client in a segment, independent of health score.</p>
        <div className="grid gap-4 lg:grid-cols-3">
          {overview.segmentPlaybooks.map((pb) => (
            <div key={pb.id} className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-display text-lg text-slate-900 dark:text-white">{pb.title}</h3>
                <span className="rounded-full border border-slate-200 px-2 py-0.5 font-mono text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  {clientCountLabel(overview.segmentCounts.get(pb.segmentKey!) ?? 0)}
                </span>
              </div>
              {pb.description && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{pb.description}</p>}
              <div className="mt-3">
                <PlayList tasks={pb.tasks} />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-5">
        <div>
          <h2 className="text-xs font-semibold tracking-wide text-slate-900 uppercase dark:text-slate-100">Tier Interventions</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">A distinct play per segment per health band — nine plays, not one-size-fits-all.</p>
        </div>
        {overview.tierGroups.map((group) => (
          <div key={group.segmentKey ?? "all"} className="space-y-3">
            <h3 className="font-display text-lg text-slate-800 dark:text-slate-100">{group.segmentLabel}</h3>
            <div className="grid gap-4 lg:grid-cols-3">
              {group.plays.map((pb) => (
                <div key={pb.id} className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-start justify-between gap-2">
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${tierColorClasses(BAND_COLOR[pb.band])}`}>{BAND_LABEL[pb.band]}</span>
                    <span className="rounded-full border border-slate-200 px-2 py-0.5 font-mono text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
                      {clientCountLabel(pb.clientCount)}
                    </span>
                  </div>
                  <h4 className="font-display mt-2 text-base text-slate-900 dark:text-white">{pb.title}</h4>
                  {pb.description && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{pb.description}</p>}
                  {firstActionCaption(pb.tasks) && (
                    <p className="mt-1 text-[11px] font-medium text-brand-gold-light dark:text-brand-gold">{firstActionCaption(pb.tasks)}</p>
                  )}
                  <div className="mt-3">
                    <PlayList tasks={pb.tasks} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-xs font-semibold tracking-wide text-slate-900 uppercase dark:text-slate-100">Lifecycle Plays</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">Triggered by where an account sits in its relationship with TMV — computed, not stored.</p>
        <div className="grid gap-4 lg:grid-cols-2">
          {overview.lifecyclePlaybooks.map((pb) => {
            const stage = pb.lifecycleStage as keyof typeof LIFECYCLE_STAGE_LABEL;
            return (
              <div key={pb.id} className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white" style={{ background: LIFECYCLE_COLOR_VAR[stage] }}>
                      {LIFECYCLE_STAGE_LABEL[stage]?.toUpperCase()}
                    </span>
                    <h3 className="font-display text-lg text-slate-900 dark:text-white">{pb.title}</h3>
                  </div>
                  <span className="rounded-full border border-slate-200 px-2 py-0.5 font-mono text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    {clientCountLabel(overview.lifecycleCounts.get(stage) ?? 0)}
                  </span>
                </div>
                {pb.description && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{pb.description}</p>}
                <div className="mt-3">
                  <PlayList tasks={pb.tasks} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xs font-semibold tracking-wide text-slate-900 uppercase dark:text-slate-100">Event Triggers</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">Fire on signal, ahead of the daily cycle.</p>
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-left text-[10.5px] font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
                <th className="px-5 py-2.5">Signal</th>
                <th className="px-3 py-2.5">Next Play</th>
                <th className="px-3 py-2.5">From</th>
                <th className="px-3 py-2.5">Due</th>
              </tr>
            </thead>
            <tbody>
              {overview.triggeredTasks.map((t) => (
                <tr key={t.id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-5 py-3 font-medium text-slate-800 dark:text-slate-100">{t.signalLabel}</td>
                  <td className="px-3 py-3 text-slate-600 dark:text-slate-300">{t.title}</td>
                  <td className="px-3 py-3 text-slate-500 dark:text-slate-400">{t.playbookTitle}</td>
                  <td className="px-3 py-3 font-mono text-slate-500 dark:text-slate-400">{t.offsetDays == null ? "—" : t.offsetDays === 0 ? "Same day" : `+${t.offsetDays}d`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
