import { requireUser } from "@/lib/auth-helpers";
import { getPortfolioOverview, getOverdueAndUpcomingTasks } from "@/lib/dashboard-data";
import { StatTile, Card, CardHeader, CardBody } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { tierColorClasses } from "@/lib/tier-style";
import { DROPPED_TIER_KEY } from "@/lib/health-scoring";
import Link from "next/link";
import { formatDistanceToNow } from "date-fns";

function currency(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

export default async function DashboardPage() {
  await requireUser();
  const [overview, tasks] = await Promise.all([getPortfolioOverview(), getOverdueAndUpcomingTasks()]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <h1 className="font-display text-2xl text-brand-navy dark:text-white">Portfolio overview</h1>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatTile label="Accounts" value={overview.accountCount} />
        <StatTile label="Total TTM revenue" value={currency(overview.totalRevenue)} />
        <StatTile label="Tasks overdue" value={overview.overdueCount} />
        <StatTile label="Due within 7 days" value={overview.dueSoonCount} />
      </div>

      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold">Health distribution</h2>
        </CardHeader>
        <CardBody className="flex flex-wrap gap-2">
          {overview.tiers.map((tier) => (
            <Badge key={tier.key} colorClasses={tierColorClasses(tier.color)}>
              {tier.label}: {overview.tierCounts.get(tier.key) ?? 0}
            </Badge>
          ))}
          <Badge colorClasses={tierColorClasses("slate")}>Dropped: {overview.tierCounts.get(DROPPED_TIER_KEY) ?? 0}</Badge>
          {(overview.tierCounts.get("UNSCORED") ?? 0) > 0 && (
            <Badge colorClasses={tierColorClasses("slate")}>Unscored: {overview.tierCounts.get("UNSCORED")}</Badge>
          )}
        </CardBody>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">High-value Green — expansion candidates</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Strategic/High Potential accounts scoring Excellent or OK</p>
          </CardHeader>
          <CardBody className="space-y-2">
            {overview.highValueGreen.length === 0 && <p className="text-sm text-slate-500">None right now.</p>}
            {overview.highValueGreen.map(({ account }) => (
              <Link key={account.id} href={`/accounts/${account.id}`} className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800">
                <span className="text-sm font-medium">{account.name}</span>
                <span className="text-xs text-slate-500">{currency(account.ttmRevenue)}</span>
              </Link>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Important Yellow/Red — needs intervention</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Strategic/High Potential accounts at risk or dropped</p>
          </CardHeader>
          <CardBody className="space-y-2">
            {overview.importantAtRisk.length === 0 && <p className="text-sm text-slate-500">None right now.</p>}
            {overview.importantAtRisk.map(({ account }) => (
              <Link key={account.id} href={`/accounts/${account.id}`} className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800">
                <span className="text-sm font-medium">{account.name}</span>
                <span className="text-xs text-slate-500">{currency(account.ttmRevenue)}</span>
              </Link>
            ))}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Overdue tasks</h2>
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
            <h2 className="text-sm font-semibold">Upcoming (next 7 days)</h2>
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
