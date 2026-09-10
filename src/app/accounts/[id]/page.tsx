import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth-helpers";
import { getAccountDetail } from "@/lib/accounts-data";
import { Card, CardHeader, CardBody } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { tierColorClasses, SCORE_VALUE_CLASSES, SCORE_VALUE_LABEL } from "@/lib/tier-style";
import {
  updateIndicatorScoreAction,
  updateAccountFieldsAction,
  createTaskAction,
  completeTaskAction,
  addActivityNoteAction,
  generatePlaybookTasksAction,
} from "@/lib/actions/account-actions";
import { formatDistanceToNow } from "date-fns";

function currency(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

function dateInputValue(date: Date | null) {
  return date ? new Date(date).toISOString().slice(0, 10) : "";
}

export default async function AccountDetailPage({ params }: PageProps<"/accounts/[id]">) {
  await requireUser();
  const { id } = await params;
  const data = await getAccountDetail(id);
  if (!data) notFound();

  const { account, currentScores, tiers, health, tasks, activity, owners, sponsors, segments, playbooks } = data;

  const displayTier = tiers.find((t) => t.key === health?.displayTierKey);
  const isDropped = health?.displayTierKey === "DROPPED";
  const openTasks = tasks.filter((t) => t.status === "OPEN");
  const doneTasks = tasks.filter((t) => t.status === "DONE");

  const segmentPlaybooks = playbooks.filter((p) => p.segmentKey === account.segmentKey);
  const interventionPlaybooks = playbooks.filter((p) => p.tierKey && p.tierKey === health?.tierKey);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl text-brand-navy dark:text-white">{account.name}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {account.segment.label} · Owner {account.owner.name} · {currency(account.ttmRevenue)} TTM
            {account.sponsor && <> · Sponsor {account.sponsor.name}</>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isDropped ? (
            <Badge colorClasses={tierColorClasses("slate")}>Dropped</Badge>
          ) : displayTier ? (
            <Badge colorClasses={tierColorClasses(displayTier.color)}>
              {displayTier.label} {health?.compositeScore != null ? `· ${Math.round(health.compositeScore * 100)}%` : ""}
            </Badge>
          ) : (
            <Badge colorClasses={tierColorClasses("slate")}>Unscored</Badge>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold">Health score breakdown</h2>
            </CardHeader>
            <CardBody className="space-y-3">
              {health?.breakdown.indicators.map((entry) => (
                <div key={entry.indicatorId} className="rounded-md border border-slate-200 p-3 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">{entry.indicatorLabel}</span>
                    <Badge colorClasses={SCORE_VALUE_CLASSES[entry.value]}>{SCORE_VALUE_LABEL[entry.value]}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Weight {Math.round(entry.originalWeight * 100)}%
                    {entry.renormalizedWeight !== null && entry.renormalizedWeight !== entry.originalWeight && (
                      <> (renormalized to {Math.round(entry.renormalizedWeight * 100)}% since other indicators are missing)</>
                    )}
                    {entry.contribution !== null && <> · contributes {Math.round(entry.contribution * 100)}%</>}
                  </p>
                  <form action={updateIndicatorScoreAction} className="mt-2 flex flex-wrap items-center gap-2">
                    <input type="hidden" name="accountId" value={account.id} />
                    <input type="hidden" name="indicatorId" value={entry.indicatorId} />
                    <select name="value" defaultValue={currentScores.get(entry.indicatorId) ?? "MISSING"} className="rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800">
                      <option value="RED">Red</option>
                      <option value="YELLOW">Yellow</option>
                      <option value="GREEN">Green</option>
                      <option value="MISSING">Missing / uncertain</option>
                    </select>
                    <input name="note" placeholder="Note (optional)" className="flex-1 min-w-[8rem] rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800" />
                    <button type="submit" className="rounded-md bg-brand-navy px-2 py-1 text-xs font-medium text-white hover:bg-brand-navy-light dark:bg-brand-gold dark:text-brand-navy">
                      Record
                    </button>
                  </form>
                </div>
              ))}
              {health?.breakdown.missingIndicatorLabels.length ? (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  Missing data for: {health.breakdown.missingIndicatorLabels.join(", ")} — weights above were renormalized across the remaining indicators.
                </p>
              ) : null}
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold">Tasks</h2>
            </CardHeader>
            <CardBody className="space-y-4">
              <div className="space-y-2">
                {openTasks.length === 0 && <p className="text-sm text-slate-500">No open tasks.</p>}
                {openTasks.map((task) => (
                  <div key={task.id} className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-800">
                    <div>
                      <p className="text-sm font-medium">{task.title}</p>
                      <p className="text-xs text-slate-500">
                        Due {new Date(task.dueDate).toLocaleDateString()} ({formatDistanceToNow(task.dueDate, { addSuffix: true })}) · {task.owner.name}
                      </p>
                    </div>
                    <form action={completeTaskAction}>
                      <input type="hidden" name="taskId" value={task.id} />
                      <input type="hidden" name="accountId" value={account.id} />
                      <button type="submit" className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                        Mark done
                      </button>
                    </form>
                  </div>
                ))}
              </div>

              <details>
                <summary className="cursor-pointer text-xs text-slate-500">{doneTasks.length} completed</summary>
                <div className="mt-2 space-y-1">
                  {doneTasks.map((task) => (
                    <p key={task.id} className="text-xs text-slate-500 line-through">
                      {task.title} — completed {task.completedAt ? new Date(task.completedAt).toLocaleDateString() : ""}
                    </p>
                  ))}
                </div>
              </details>

              <form action={createTaskAction} className="flex flex-wrap items-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <input type="hidden" name="accountId" value={account.id} />
                <input name="title" required placeholder="New task title" className="rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800" />
                <input type="date" name="dueDate" required className="rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800" />
                <select name="ownerId" defaultValue={account.ownerId} className="rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800">
                  {owners.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
                <button type="submit" className="rounded-md bg-brand-navy px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-navy-light dark:bg-brand-gold dark:text-brand-navy">
                  Add task
                </button>
              </form>

              <form action={generatePlaybookTasksAction}>
                <input type="hidden" name="accountId" value={account.id} />
                <button type="submit" className="text-xs text-slate-500 underline hover:text-slate-900 dark:hover:text-white">
                  Generate this period&apos;s recurring playbook tasks
                </button>
              </form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold">Activity timeline</h2>
            </CardHeader>
            <CardBody className="space-y-3">
              <form action={addActivityNoteAction} className="flex gap-2">
                <input type="hidden" name="accountId" value={account.id} />
                <input name="content" placeholder="Add a note…" className="flex-1 rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800" />
                <button type="submit" className="rounded-md border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                  Add
                </button>
              </form>
              <div className="space-y-2">
                {activity.map((entry) => (
                  <div key={entry.id} className="text-sm">
                    <span className="text-slate-400">{new Date(entry.occurredAt).toLocaleDateString()}</span>{" "}
                    <span className="text-xs uppercase text-slate-400">[{entry.type}]</span> {entry.content}
                    <span className="text-xs text-slate-400"> — {entry.createdBy.name}</span>
                  </div>
                ))}
                {activity.length === 0 && <p className="text-sm text-slate-500">No activity yet.</p>}
              </div>
            </CardBody>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold">Account details</h2>
            </CardHeader>
            <CardBody>
              <form action={updateAccountFieldsAction} className="space-y-3 text-sm">
                <input type="hidden" name="accountId" value={account.id} />
                <Field label="Segment">
                  <select name="segmentKey" defaultValue={account.segmentKey} className="w-full rounded-md border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800">
                    {segments.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Owner">
                  <select name="ownerId" defaultValue={account.ownerId} className="w-full rounded-md border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800">
                    {owners.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Sponsor">
                  <select name="sponsorId" defaultValue={account.sponsorId ?? ""} className="w-full rounded-md border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800">
                    <option value="">None</option>
                    {sponsors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="TTM revenue ($)">
                  <input type="number" name="ttmRevenue" defaultValue={account.ttmRevenue} className="w-full rounded-md border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800" />
                </Field>
                <Field label="Searches completed">
                  <input type="number" name="searchesCompleted" defaultValue={account.searchesCompleted} className="w-full rounded-md border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800" />
                </Field>
                <Field label="Last placement date">
                  <input type="date" name="lastPlacementDate" defaultValue={dateInputValue(account.lastPlacementDate)} className="w-full rounded-md border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800" />
                </Field>
                <Field label="Notes">
                  <textarea name="notes" defaultValue={account.notes ?? ""} rows={3} className="w-full rounded-md border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800" />
                </Field>
                <Field label="Next action">
                  <input name="nextAction" defaultValue={account.nextAction ?? ""} className="w-full rounded-md border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800" />
                </Field>
                <Field label="Next action owner">
                  <select name="nextActionOwnerId" defaultValue={account.nextActionOwnerId ?? ""} className="w-full rounded-md border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800">
                    <option value="">Unassigned</option>
                    {owners.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Next action due">
                  <input type="date" name="nextActionDueDate" defaultValue={dateInputValue(account.nextActionDueDate)} className="w-full rounded-md border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800" />
                </Field>
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="dropped" defaultChecked={account.dropped} />
                  Dropped relationship (overrides computed health tier)
                </label>
                <button type="submit" className="w-full rounded-md bg-brand-navy px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-navy-light dark:bg-brand-gold dark:text-brand-navy">
                  Save
                </button>
              </form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold">Recommended playbook</h2>
            </CardHeader>
            <CardBody className="space-y-4">
              {interventionPlaybooks.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-red-600">Intervention</p>
                  {interventionPlaybooks.map((pb) => (
                    <PlaybookBlock key={pb.id} title={pb.title} description={pb.description} tasks={pb.tasks} />
                  ))}
                </div>
              )}
              {segmentPlaybooks.map((pb) => (
                <PlaybookBlock key={pb.id} title={pb.title} description={pb.description} tasks={pb.tasks} />
              ))}
              {playbooks.length === 0 && <p className="text-sm text-slate-500">No playbook configured for this segment yet.</p>}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
      {children}
    </label>
  );
}

function PlaybookBlock({
  title,
  description,
  tasks,
}: {
  title: string;
  description: string | null;
  tasks: { id: string; title: string; cadence: string; description: string | null }[];
}) {
  return (
    <div className="mb-3">
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="text-xs text-slate-500">{description}</p>}
      <ul className="mt-1 space-y-1 text-xs text-slate-600 dark:text-slate-300">
        {tasks.map((t) => (
          <li key={t.id}>
            • {t.title} <span className="text-slate-400">({t.cadence.replace(/_/g, " ")})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
