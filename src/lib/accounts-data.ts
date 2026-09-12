import "server-only";
import { prisma } from "@/lib/prisma";
import { computeHealthForAccounts, getActiveIndicators, getLatestScoresForAccounts } from "@/lib/scoring-data";

export type AccountFilters = {
  segmentKey?: string;
  tierKey?: string;
  ownerId?: string;
  sponsorId?: string;
  search?: string;
};

export async function getFilterOptions() {
  const [segments, owners, sponsors, tiers] = await Promise.all([
    prisma.segmentDef.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.user.findMany({ orderBy: { name: "asc" } }),
    prisma.sponsor.findMany({ orderBy: { name: "asc" } }),
    prisma.healthTierDef.findMany({ orderBy: { minScore: "desc" } }),
  ]);
  return { segments, owners, sponsors, tiers };
}

/** The account's "next action" isn't a stored field — it's whatever open Task is due soonest. */
export async function getEarliestOpenTaskByAccount(accountIds: string[]) {
  const tasks = await prisma.task.findMany({
    where: { accountId: { in: accountIds }, status: "OPEN" },
    include: { owner: true },
    orderBy: { dueDate: "asc" },
    distinct: ["accountId"],
  });
  return new Map(tasks.map((t) => [t.accountId, t]));
}

export async function getFilteredAccounts(filters: AccountFilters) {
  const accounts = await prisma.account.findMany({
    where: {
      segmentKey: filters.segmentKey || undefined,
      ownerId: filters.ownerId || undefined,
      sponsorId: filters.sponsorId || undefined,
      name: filters.search ? { contains: filters.search, mode: "insensitive" } : undefined,
    },
    include: { owner: true, sponsor: true, segment: true },
    orderBy: { name: "asc" },
  });

  const [healthByAccount, nextActionByAccount] = await Promise.all([
    computeHealthForAccounts(accounts.map((a) => a.id)),
    getEarliestOpenTaskByAccount(accounts.map((a) => a.id)),
  ]);

  const withHealth = accounts.map((account) => ({
    account,
    health: healthByAccount.get(account.id),
    nextAction: nextActionByAccount.get(account.id) ?? null,
  }));

  if (!filters.tierKey) return withHealth;
  return withHealth.filter((row) => row.health?.displayTierKey === filters.tierKey);
}

export async function getAccountDetail(accountId: string) {
  const account = await prisma.account.findUnique({
    where: { id: accountId },
    include: { owner: true, sponsor: true, segment: true },
  });
  if (!account) return null;

  const [indicators, scoresByAccount, tiers, health, tasks, activity, owners, sponsors, segments] = await Promise.all([
    getActiveIndicators(),
    getLatestScoresForAccounts([accountId]),
    prisma.healthTierDef.findMany({ orderBy: { minScore: "desc" } }),
    computeHealthForAccounts([accountId]),
    prisma.task.findMany({ where: { accountId }, include: { owner: true }, orderBy: { dueDate: "asc" } }),
    prisma.activityEntry.findMany({ where: { accountId }, include: { createdBy: true }, orderBy: { occurredAt: "desc" }, take: 30 }),
    prisma.user.findMany({ orderBy: { name: "asc" } }),
    prisma.sponsor.findMany({ orderBy: { name: "asc" } }),
    prisma.segmentDef.findMany({ orderBy: { sortOrder: "asc" } }),
  ]);

  const currentScores = scoresByAccount.get(accountId) ?? new Map();
  const accountHealth = health.get(accountId);

  const playbookOr: Array<{ segmentKey: string } | { tierKey: string }> = [{ segmentKey: account.segmentKey }];
  if (accountHealth?.tierKey) playbookOr.push({ tierKey: accountHealth.tierKey });

  const playbooks = await prisma.playbook.findMany({
    where: { OR: playbookOr },
    include: { tasks: { orderBy: { sortOrder: "asc" } } },
  });

  return { account, indicators, currentScores, tiers, health: accountHealth, tasks, activity, owners, sponsors, segments, playbooks };
}
