import { requireUser } from "@/lib/auth-helpers";
import { getFilterOptions, getFilteredAccounts, type AccountFilters } from "@/lib/accounts-data";
import { Badge } from "@/components/ui/badge";
import { tierColorClasses } from "@/lib/tier-style";
import { CORE_STATUS_ORDER, CORE_STATUS_LABEL } from "@/lib/dashboard-data";
import Link from "next/link";

const STATUS_BADGE_CLASSES: Record<string, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-700 border-emerald-200",
  REVIEW: "bg-amber-50 text-amber-700 border-amber-200",
  DORMANT: "bg-slate-100 text-slate-600 border-slate-200",
  LOST: "bg-rose-50 text-rose-700 border-rose-200",
};

function currency(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

export default async function AccountsPage({ searchParams }: PageProps<"/accounts">) {
  await requireUser();
  const params = await searchParams;
  const get = (key: string) => (typeof params[key] === "string" ? (params[key] as string) : undefined);

  const filters: AccountFilters = {
    segmentKey: get("segment"),
    tierKey: get("tier"),
    ownerId: get("owner"),
    sponsorId: get("sponsor"),
    status: get("status") as AccountFilters["status"],
    search: get("q"),
  };

  const [options, rows] = await Promise.all([getFilterOptions(), getFilteredAccounts(filters)]);

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-6">
      <h1 className="font-display text-2xl text-brand-navy dark:text-white">Accounts</h1>

      <form className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <FilterField label="Search">
          <input name="q" defaultValue={filters.search} placeholder="Account name…" className="rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800" />
        </FilterField>
        <FilterField label="Segment">
          <select name="segment" defaultValue={filters.segmentKey ?? ""} className="rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800">
            <option value="">All</option>
            {options.segments.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="Health">
          <select name="tier" defaultValue={filters.tierKey ?? ""} className="rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800">
            <option value="">All</option>
            {options.tiers.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
            <option value="DROPPED">Dropped</option>
          </select>
        </FilterField>
        <FilterField label="Owner">
          <select name="owner" defaultValue={filters.ownerId ?? ""} className="rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800">
            <option value="">All</option>
            {options.owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="Status">
          <select name="status" defaultValue={filters.status ?? ""} className="rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800">
            <option value="">All</option>
            {CORE_STATUS_ORDER.map((key) => (
              <option key={key} value={key}>
                {CORE_STATUS_LABEL[key]}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="Sponsor">
          <select name="sponsor" defaultValue={filters.sponsorId ?? ""} className="rounded-md border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800">
            <option value="">All</option>
            {options.sponsors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </FilterField>
        <button type="submit" className="rounded-md bg-brand-navy px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-navy-light dark:bg-brand-gold dark:text-brand-navy">
          Apply
        </button>
        <Link href="/accounts" className="text-sm text-slate-500 hover:text-slate-900 dark:hover:text-white">
          Clear
        </Link>
      </form>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <tr>
              <th className="px-4 py-2">Account</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-4 py-2">Segment</th>
              <th className="px-4 py-2">Health</th>
              <th className="px-4 py-2">Originator</th>
              <th className="px-4 py-2">Sales rep</th>
              <th className="px-4 py-2">Client partner</th>
              <th className="px-4 py-2">Sponsor</th>
              <th className="px-4 py-2">TTM revenue</th>
              <th className="px-4 py-2">Next step due</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ account, health, nextAction }) => {
              const tier = options.tiers.find((t) => t.key === health?.displayTierKey);
              const isDropped = health?.displayTierKey === "DROPPED";
              return (
                <tr key={account.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50">
                  <td className="px-4 py-2">
                    <Link href={`/accounts/${account.id}`} className="font-medium text-slate-900 hover:underline dark:text-slate-100">
                      {account.name}
                    </Link>
                  </td>
                  <td className="px-4 py-2">
                    <Badge colorClasses={STATUS_BADGE_CLASSES[account.status] ?? STATUS_BADGE_CLASSES.ACTIVE}>
                      {CORE_STATUS_LABEL[account.status as keyof typeof CORE_STATUS_LABEL]}
                    </Badge>
                  </td>
                  <td className="px-4 py-2">{account.segment.label}</td>
                  <td className="px-4 py-2">
                    {isDropped ? (
                      <Badge colorClasses={tierColorClasses("slate")}>Dropped</Badge>
                    ) : tier ? (
                      <Badge colorClasses={tierColorClasses(tier.color)}>{tier.label}</Badge>
                    ) : (
                      <Badge colorClasses={tierColorClasses("slate")}>Unscored</Badge>
                    )}
                  </td>
                  <td className="px-4 py-2">{account.owner.name}</td>
                  <td className="px-4 py-2">{account.salesRep?.name ?? "—"}</td>
                  <td className="px-4 py-2">{account.clientPartner?.name ?? "—"}</td>
                  <td className="px-4 py-2">{account.sponsor?.name ?? "—"}</td>
                  <td className="px-4 py-2">{currency(account.ttmRevenue)}</td>
                  <td className="px-4 py-2">
                    {nextAction ? (
                      <span title={nextAction.title}>{new Date(nextAction.dueDate).toLocaleDateString()}</span>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-4 text-sm text-slate-500">No accounts match these filters.</p>}
      </div>
    </div>
  );
}

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
      {label}
      {children}
    </label>
  );
}
