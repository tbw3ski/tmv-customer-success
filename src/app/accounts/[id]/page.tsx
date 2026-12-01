import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth-helpers";
import { getAccountDetail } from "@/lib/accounts-data";
import { Card, CardHeader, CardBody } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { tierColorClasses, SCORE_VALUE_CLASSES, SCORE_VALUE_LABEL } from "@/lib/tier-style";
import { LIFECYCLE_STAGE_LABEL } from "@/lib/lifecycle";
import { CORE_STATUS_LABEL } from "@/lib/dashboard-data";

const STATUS_BADGE_CLASSES: Record<string, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-700 border-emerald-200",
  REVIEW: "bg-amber-50 text-amber-700 border-amber-200",
  DORMANT: "bg-slate-100 text-slate-600 border-slate-200",
  LOST: "bg-rose-50 text-rose-700 border-rose-200",
};
import {
  updateIndicatorScoreAction,
  updateAccountFieldsAction,
  createTaskAction,
  completeTaskAction,
  addActivityNoteAction,
  generatePlaybookTasksAction,
} from "@/lib/actions/account-actions";
import { addContactAction, markContactDepartedAction } from "@/lib/actions/contact-actions";
import { createExpansionOpportunityAction, updateExpansionStatusAction } from "@/lib/actions/expansion-actions";
import { DraftAndNudge } from "@/components/draft-and-nudge";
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

  const { account, currentScores, tiers, health, tasks, activity, owners, sponsors, segments, playbooks, contacts, expansionOpportunities } = data;

  const displayTier = tiers.find((t) => t.key === health?.displayTierKey);
  const isDropped = health?.displayTierKey === "DROPPED";
  const openTasks = tasks.filter((t) => t.status === "OPEN");
  const doneTasks = tasks.filter((t) => t.status === "DONE");
  // "Next action" isn't a stored field — it's whichever open task is due soonest (openTasks is
  // already ordered by dueDate asc via the query in getAccountDetail).
  const nextAction = openTasks[0] ?? null;

  // Every returned playbook already matches this account (see getAccountDetail's query) —
  // this just sorts each into one display section. Tier takes precedence: a playbook with
  // both segmentKey and tierKey set (Matt's segment×tier matrix) is a distinct intervention,
  // not a routine cadence item, even though its segmentKey also matches.
  const interventionPlaybooks = playbooks.filter((p) => p.tierKey);
  const lifecyclePlaybooks = playbooks.filter((p) => !p.tierKey && p.lifecycleStage);
  const segmentPlaybooks = playbooks.filter((p) => !p.tierKey && !p.lifecycleStage);

  const activeContacts = contacts.filter((c) => !c.departed);
  const departedContacts = contacts.filter((c) => c.departed);
  const openExpansions = expansionOpportunities.filter((e) => e.status === "OPEN");
  const closedExpansions = expansionOpportunities.filter((e) => e.status !== "OPEN");

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl text-brand-navy dark:text-white">{account.name}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {account.segment.label} · Originator {account.owner.name} · {currency(account.ttmRevenue)} TTM
            {account.sponsor && <> · Sponsor {account.sponsor.name}</>}
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Sales rep {account.salesRep?.name ?? "—"} · Client partner {account.clientPartner?.name ?? "—"}
          </p>
          <p className="mt-1 text-sm">
            <span className="font-medium text-slate-600 dark:text-slate-300">Next action: </span>
            {nextAction ? (
              <span className="text-slate-500 dark:text-slate-400">
                {nextAction.title} — due {new Date(nextAction.dueDate).toLocaleDateString()} ({nextAction.owner.name})
              </span>
            ) : (
              <span className="text-slate-400">None open</span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge colorClasses={STATUS_BADGE_CLASSES[account.status] ?? STATUS_BADGE_CLASSES.ACTIVE}>
            {CORE_STATUS_LABEL[account.status as keyof typeof CORE_STATUS_LABEL]}
          </Badge>
          {health?.lifecycleStage && (
            <Badge colorClasses={tierColorClasses("slate")}>{LIFECYCLE_STAGE_LABEL[health.lifecycleStage]}</Badge>
          )}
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
                  <div key={task.id} className="flex items-start justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 dark:border-slate-800">
                    <div>
                      <p className="text-sm font-medium">{task.title}</p>
                      <p className="text-xs text-slate-500">
                        Due {new Date(task.dueDate).toLocaleDateString()} ({formatDistanceToNow(task.dueDate, { addSuffix: true })}) · {task.owner.name}
                      </p>
                      <div className="mt-1.5">
                        <DraftAndNudge taskId={task.id} accountId={account.id} draftContent={task.draftContent} nudgeSentAt={task.nudgeSentAt} />
                      </div>
                    </div>
                    <form action={completeTaskAction} className="shrink-0">
                      <input type="hidden" name="taskId" value={task.id} />
                      <input type="hidden" name="accountId" value={account.id} />
                      <button type="submit" className="rounded-md border border-slate-300 px-2 py-1 text-xs whitespace-nowrap hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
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
                <Field label="Status">
                  <select name="status" defaultValue={account.status} className="w-full rounded-md border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800">
                    <option value="ACTIVE">Active</option>
                    <option value="REVIEW">Review</option>
                    <option value="DORMANT">Dormant</option>
                    <option value="LOST">Lost</option>
                  </select>
                </Field>
                <Field label="Sales rep">
                  <select name="salesRepId" defaultValue={account.salesRepId ?? ""} className="w-full rounded-md border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800">
                    <option value="">Unassigned</option>
                    {owners.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Client partner">
                  <select name="clientPartnerId" defaultValue={account.clientPartnerId ?? ""} className="w-full rounded-md border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800">
                    <option value="">Unassigned</option>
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
              {lifecyclePlaybooks.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {health?.lifecycleStage ? LIFECYCLE_STAGE_LABEL[health.lifecycleStage] : "Lifecycle"}
                  </p>
                  {lifecyclePlaybooks.map((pb) => (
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

          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold">Contacts</h2>
            </CardHeader>
            <CardBody className="space-y-3">
              <div className="space-y-2">
                {activeContacts.length === 0 && <p className="text-sm text-slate-500">No contacts yet.</p>}
                {activeContacts.map((contact) => (
                  <div key={contact.id} className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 dark:border-slate-800">
                    <div>
                      <p className="text-sm font-medium">
                        {contact.name}{" "}
                        {contact.roleType === "CHAMPION" && (
                          <span className="text-xs font-normal text-slate-400">(Champion)</span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500">
                        {contact.title ?? contact.roleType.replace(/_/g, " ")}
                        {contact.email && <> · {contact.email}</>}
                      </p>
                    </div>
                    <form action={markContactDepartedAction}>
                      <input type="hidden" name="contactId" value={contact.id} />
                      <input type="hidden" name="accountId" value={account.id} />
                      <button type="submit" className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                        Mark departed
                      </button>
                    </form>
                  </div>
                ))}
              </div>

              {departedContacts.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-xs text-slate-500">{departedContacts.length} departed</summary>
                  <div className="mt-2 space-y-1">
                    {departedContacts.map((contact) => (
                      <p key={contact.id} className="text-xs text-slate-500 line-through">
                        {contact.name} — {contact.title ?? contact.roleType.replace(/_/g, " ")}
                      </p>
                    ))}
                  </div>
                </details>
              )}

              <form action={addContactAction} className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <input type="hidden" name="accountId" value={account.id} />
                <input name="name" required placeholder="Name" className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800" />
                <div className="flex flex-wrap gap-2">
                  <input name="title" placeholder="Title (optional)" className="flex-1 min-w-[8rem] rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800" />
                  <select name="roleType" defaultValue="OTHER" className="rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800">
                    <option value="CHAMPION">Champion</option>
                    <option value="ECONOMIC_BUYER">Economic buyer</option>
                    <option value="HIRING_MANAGER">Hiring manager</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
                <input name="email" type="email" placeholder="Email (optional)" className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800" />
                <button type="submit" className="w-full rounded-md bg-brand-navy px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-navy-light dark:bg-brand-gold dark:text-brand-navy">
                  Add contact
                </button>
              </form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold">Expansion opportunities</h2>
            </CardHeader>
            <CardBody className="space-y-3">
              <div className="space-y-2">
                {openExpansions.length === 0 && <p className="text-sm text-slate-500">No open opportunities.</p>}
                {openExpansions.map((exp) => (
                  <div key={exp.id} className="rounded-md border border-slate-200 px-3 py-2 dark:border-slate-800">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium">{exp.description}</p>
                        <p className="text-xs text-slate-500">
                          {exp.expectedRole && <>{exp.expectedRole} · </>}
                          {exp.expectedTiming && <>{exp.expectedTiming} · </>}
                          {exp.likelihood.charAt(0) + exp.likelihood.slice(1).toLowerCase()} likelihood
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <form action={updateExpansionStatusAction}>
                          <input type="hidden" name="id" value={exp.id} />
                          <input type="hidden" name="accountId" value={account.id} />
                          <input type="hidden" name="status" value="WON" />
                          <button type="submit" className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                            Won
                          </button>
                        </form>
                        <form action={updateExpansionStatusAction}>
                          <input type="hidden" name="id" value={exp.id} />
                          <input type="hidden" name="accountId" value={account.id} />
                          <input type="hidden" name="status" value="LOST" />
                          <button type="submit" className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                            Lost
                          </button>
                        </form>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {closedExpansions.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-xs text-slate-500">{closedExpansions.length} closed</summary>
                  <div className="mt-2 space-y-1">
                    {closedExpansions.map((exp) => (
                      <p key={exp.id} className="text-xs text-slate-500 line-through">
                        {exp.description} — {exp.status}
                      </p>
                    ))}
                  </div>
                </details>
              )}

              <form action={createExpansionOpportunityAction} className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <input type="hidden" name="accountId" value={account.id} />
                <input name="description" required placeholder="Opportunity description" className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800" />
                <div className="flex flex-wrap gap-2">
                  <input name="expectedRole" placeholder="Expected role (optional)" className="flex-1 min-w-[8rem] rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800" />
                  <input name="expectedTiming" placeholder="Timing (optional)" className="flex-1 min-w-[6rem] rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800" />
                </div>
                <select name="likelihood" defaultValue="MEDIUM" className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800">
                  <option value="LOW">Low likelihood</option>
                  <option value="MEDIUM">Medium likelihood</option>
                  <option value="HIGH">High likelihood</option>
                </select>
                <button type="submit" className="w-full rounded-md bg-brand-navy px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-navy-light dark:bg-brand-gold dark:text-brand-navy">
                  Add opportunity
                </button>
              </form>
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
