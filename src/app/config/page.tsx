import { requireAdmin } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { Card, CardHeader, CardBody } from "@/components/ui/card";
import { IndicatorsEditor } from "@/components/config/indicators-editor";
import { updateTierAction, updateSegmentAction, createPlaybookTaskAction, deletePlaybookTaskAction } from "@/lib/actions/config-actions";

export default async function ConfigPage() {
  await requireAdmin();

  const [indicators, tiers, segments, playbooks, weights] = await Promise.all([
    prisma.indicatorDef.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.healthTierDef.findMany({ orderBy: { minScore: "desc" } }),
    prisma.segmentDef.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.playbook.findMany({ include: { tasks: { orderBy: { sortOrder: "asc" } }, segment: true, tier: true } }),
    prisma.indicatorWeight.findMany(),
  ]);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <h1 className="font-display text-2xl text-brand-navy dark:text-white">Configuration</h1>

      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold">Health indicators & weights</h2>
        </CardHeader>
        <CardBody>
          <IndicatorsEditor indicators={indicators} segments={segments} weights={weights} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold">Health tiers</h2>
        </CardHeader>
        <CardBody className="space-y-2">
          {tiers.map((tier) => (
            <form key={tier.id} action={updateTierAction} className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 p-2 text-sm dark:border-slate-800">
              <input type="hidden" name="id" value={tier.id} />
              <input name="label" defaultValue={tier.label} className="w-40 rounded-md border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800" />
              <label className="flex items-center gap-1 text-xs text-slate-500">
                Min score
                <input type="number" name="minScore" defaultValue={Math.round(tier.minScore * 100)} className="w-16 rounded-md border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800" />%
              </label>
              <input name="color" defaultValue={tier.color} className="w-24 rounded-md border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800" title="Tailwind color token: emerald, green, amber, red, slate" />
              <button type="submit" className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                Save
              </button>
            </form>
          ))}
          <p className="text-xs text-slate-500">&ldquo;Dropped&rdquo; is a manual per-account override, not a threshold tier — set it on the account detail page.</p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold">Segments</h2>
        </CardHeader>
        <CardBody className="space-y-2">
          {segments.map((segment) => (
            <form key={segment.id} action={updateSegmentAction} className="rounded-md border border-slate-200 p-2 dark:border-slate-800">
              <input type="hidden" name="id" value={segment.id} />
              <div className="flex flex-wrap items-center gap-2">
                <input name="label" defaultValue={segment.label} className="w-40 rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800" />
                <button type="submit" className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                  Save
                </button>
              </div>
              <textarea name="criteriaText" defaultValue={segment.criteriaText} rows={2} className="mt-2 w-full rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800" />
            </form>
          ))}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold">Playbooks</h2>
          <p className="text-xs text-slate-500">Segment playbooks set the routine touch cadence; tier playbooks (e.g. the Red Account Playbook) are interventions triggered by health, independent of segment.</p>
        </CardHeader>
        <CardBody className="space-y-4">
          {playbooks.map((playbook) => (
            <div key={playbook.id} className="rounded-md border border-slate-200 p-3 dark:border-slate-800">
              <p className="text-sm font-medium">
                {playbook.title}{" "}
                <span className="text-xs font-normal text-slate-500">
                  {playbook.segment ? `· ${playbook.segment.label} segment` : ""}
                  {playbook.tier ? `· triggered at ${playbook.tier.label}` : ""}
                </span>
              </p>
              {playbook.description && <p className="text-xs text-slate-500">{playbook.description}</p>}
              <ul className="mt-2 space-y-1 text-sm">
                {playbook.tasks.map((task) => (
                  <li key={task.id} className="flex items-center justify-between gap-2">
                    <span>
                      {task.title}{" "}
                      <span className="text-xs text-slate-400">
                        ({task.cadence.replace(/_/g, " ")}
                        {task.offsetDays ? `, +${task.offsetDays}d` : ""}
                        {task.triggerKey ? `, fires on ${task.triggerKey} = ${task.triggerValue}` : ""})
                      </span>
                    </span>
                    <form action={deletePlaybookTaskAction}>
                      <input type="hidden" name="id" value={task.id} />
                      <button type="submit" className="text-xs text-slate-400 hover:text-red-600">
                        Remove
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
              <form action={createPlaybookTaskAction} className="mt-2 flex flex-wrap items-end gap-2 border-t border-slate-200 pt-2 dark:border-slate-800">
                <input type="hidden" name="playbookId" value={playbook.id} />
                <input name="title" placeholder="Task title" required className="rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800" />
                <select name="cadence" className="rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800">
                  <option value="post_placement_90d">Post-placement (90d)</option>
                  <option value="quarterly">Quarterly</option>
                  <option value="semiannual">Semiannual</option>
                  <option value="annual">Annual</option>
                  <option value="on_trigger">Event-triggered only</option>
                </select>
                <input type="number" name="offsetDays" placeholder="Offset days" className="w-28 rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800" />
                <select name="triggerIndicatorKey" defaultValue="" className="rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800" title="Optional: fire this task immediately when the chosen indicator grades to the selected value">
                  <option value="">No trigger (scheduled only)</option>
                  {indicators.map((indicator) => (
                    <option key={indicator.key} value={indicator.key}>
                      Trigger on {indicator.label}
                    </option>
                  ))}
                </select>
                <select name="triggerValue" defaultValue="RED" className="rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800" title="Which grade of the chosen indicator fires this task">
                  <option value="RED">= Red (escalation)</option>
                  <option value="YELLOW">= Yellow</option>
                  <option value="GREEN">= Green (expansion signal)</option>
                </select>
                <button type="submit" className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                  Add task
                </button>
              </form>
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}
