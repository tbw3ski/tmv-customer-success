import { PrismaClient, type ScoreValue } from "@prisma/client";
import bcrypt from "bcryptjs";
import { computeHealth } from "../src/lib/health-scoring";

const prisma = new PrismaClient();

// Real account names, segments, and sponsor tags pulled from TMV's own
// "Health Scoring Workshop" spreadsheet (Scoring Sandbox tab). Revenue,
// dates, owners, and health scores below are fabricated on top since the
// spreadsheet's own revenue column was left blank ("to be populated from
// TMV CRM") — see README.md.
const ACCOUNTS: { name: string; segment: "HIGH" | "MEDIUM" | "LOW"; sponsor?: string }[] = [
  { name: "Ace Home Services", segment: "HIGH" },
  { name: "AIC", segment: "MEDIUM" },
  { name: "Albers Aerospace", segment: "MEDIUM" },
  { name: "All Security Equipment", segment: "LOW" },
  { name: "Alta Peak (Sunvek)", segment: "MEDIUM" },
  { name: "Alvita Care", segment: "MEDIUM" },
  { name: "American Bedding Manufacturers", segment: "LOW" },
  { name: "Andersen Commercial Plumbing", segment: "HIGH", sponsor: "Sun Capital" },
  { name: "AP-Networks", segment: "LOW" },
  { name: "Apex Service Partners", segment: "HIGH", sponsor: "Alpine Investors" },
  { name: "Aspen Standard Wealth", segment: "MEDIUM" },
  { name: "Base Operations", segment: "LOW" },
  { name: "BroadTree Partners - PDI", segment: "HIGH", sponsor: "BroadTree Partners" },
  { name: "Children of Fallen Patriots", segment: "LOW" },
  { name: "Cobalt", segment: "MEDIUM" },
  { name: "Dane Equity", segment: "MEDIUM" },
  { name: "Grey Fox", segment: "LOW" },
  { name: "Guardian Restoration Partners", segment: "HIGH" },
  { name: "HavocAI", segment: "MEDIUM" },
  { name: "HurtVet", segment: "LOW" },
  { name: "Legacy Service Partners", segment: "HIGH" },
  { name: "MDAlly", segment: "MEDIUM" },
  { name: "Mosaic Service Partners", segment: "HIGH", sponsor: "Alpine Investors" },
  { name: "Oakline Properties", segment: "MEDIUM" },
  { name: "Paschal Air, Plumbing and Electric", segment: "MEDIUM" },
  { name: "PSC - Pacific Southwest Container", segment: "MEDIUM" },
  { name: "PSG - CnC Fence", segment: "HIGH", sponsor: "PSG (Providence Strategic Growth)" },
  { name: "RADICL", segment: "MEDIUM" },
  { name: "Rogall+Co", segment: "MEDIUM" },
  { name: "Sanders & Johnson", segment: "LOW" },
  { name: "Sila Services", segment: "HIGH" },
  { name: "Smile Brands", segment: "HIGH" },
  { name: "TF Vector", segment: "MEDIUM" },
  { name: "Total Apartment Solutions - Dallas, Turns", segment: "MEDIUM" },
  { name: "Trivest Equity Partners - PoolTek", segment: "HIGH", sponsor: "Trivest Partners" },
  { name: "Vale Concepts", segment: "LOW" },
  { name: "Vector", segment: "MEDIUM" },
  { name: "Vertex Service Partners", segment: "HIGH" },
  { name: "Any Hour Group", segment: "HIGH" },
  { name: "E-J Electric", segment: "MEDIUM" },
  { name: "Gladius Christi", segment: "LOW" },
  { name: "Madison Air", segment: "MEDIUM" },
  { name: "AID", segment: "LOW" },
  { name: "Wall Works", segment: "LOW" },
  { name: "Ameri-Cans", segment: "LOW" },
];

// Score patterns (R/Y/G/MISSING per indicator, in indicator sortOrder) chosen
// so composite math (weights .4/.2/.2/.1/.1; R=1/3, Y=2/3, G=1) lands in each
// tier, cycled across accounts so every segment sees every tier at least once.
const PATTERNS: { name: string; values: ScoreValue[] }[] = [
  { name: "excellent", values: ["GREEN", "GREEN", "GREEN", "GREEN", "GREEN"] },
  { name: "ok-high", values: ["GREEN", "GREEN", "GREEN", "GREEN", "YELLOW"] },
  { name: "ok-low", values: ["YELLOW", "YELLOW", "GREEN", "YELLOW", "YELLOW"] },
  { name: "needs-work", values: ["YELLOW", "RED", "YELLOW", "GREEN", "YELLOW"] },
  { name: "needs-work-2", values: ["RED", "GREEN", "YELLOW", "YELLOW", "YELLOW"] },
  { name: "bad", values: ["RED", "RED", "YELLOW", "YELLOW", "YELLOW"] },
  { name: "bad-2", values: ["RED", "RED", "RED", "RED", "RED"] },
  { name: "missing-mix", values: ["YELLOW", "MISSING", "GREEN", "YELLOW", "MISSING"] },
];

function daysAgo(days: number) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}
function daysFromNow(days: number) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

async function main() {
  const passwordHash = await bcrypt.hash("changeme123", 10);

  const admin = await prisma.user.upsert({
    where: { email: "bray@themilvet.org" },
    update: {},
    create: { name: "Bray", email: "bray@themilvet.org", passwordHash, role: "ADMIN" },
  });

  const ownerNames = ["Tyler", "Nick", "Julia", "Jim"];
  const owners = await Promise.all(
    ownerNames.map((name) =>
      prisma.user.upsert({
        where: { email: `${name.toLowerCase()}@themilvet.org` },
        update: {},
        create: { name, email: `${name.toLowerCase()}@themilvet.org`, passwordHash, role: "ACCOUNT_OWNER" },
      })
    )
  );

  const segmentDefs = [
    { key: "HIGH", label: "High", sortOrder: 0, criteriaText: "PE-backed sponsors, large conglomerates, Fortune 500s, or highly referenceable accounts with substantial hiring/expansion potential." },
    { key: "MEDIUM", label: "Medium", sortOrder: 1, criteriaText: "Companies likely to run a few searches per year." },
    { key: "LOW", label: "Low", sortOrder: 2, criteriaText: "Likely one-and-done accounts that should still be kept warm for re-engagement." },
  ];
  for (const s of segmentDefs) {
    await prisma.segmentDef.upsert({ where: { key: s.key }, update: s, create: s });
  }

  const tierDefs = [
    { key: "EXCELLENT", label: "Excellent", minScore: 0.98, sortOrder: 0, color: "emerald" },
    { key: "OK", label: "OK", minScore: 0.7, sortOrder: 1, color: "green" },
    { key: "NEEDS_WORK", label: "Needs Work", minScore: 0.55, sortOrder: 2, color: "amber" },
    { key: "BAD", label: "Bad", minScore: 0, sortOrder: 3, color: "red" },
  ];
  for (const t of tierDefs) {
    await prisma.healthTierDef.upsert({ where: { key: t.key }, update: t, create: t });
  }

  const indicatorDefs = [
    {
      key: "PLACEMENT_LAST_6_WEEKS",
      label: "Placement in last 6 weeks",
      description: "A completed placement in the last 6 weeks.",
      weight: 0.4,
      sortOrder: 0,
    },
    {
      key: "ACTIVELY_HIRING",
      label: "Company actively hiring for roles we can fill",
      description: "The client has open roles right now that fit TMV's search practice.",
      weight: 0.2,
      sortOrder: 1,
    },
    {
      key: "FUNDING_OR_MA_ANNOUNCEMENT",
      label: "Fundraising or M&A announcement (last 6 months)",
      description: "A funding round, acquisition, or add-on announcement in the last 6 months — often precedes a hiring wave.",
      weight: 0.2,
      sortOrder: 2,
    },
    {
      key: "NPS_ABOVE_70",
      label: "NPS > 70 from last search",
      description: "Client satisfaction score from the most recently completed search.",
      weight: 0.1,
      sortOrder: 3,
    },
    {
      key: "OPEN_SLOT_5",
      label: "Open indicator slot #5 (TBD)",
      description: "Placeholder for the team's 5th leading indicator — see the 7-criteria test (binary, measurable, ubiquitous, matters, leading, time-bounded, actionable) before locking it in.",
      weight: 0.1,
      sortOrder: 4,
    },
  ];
  const indicators = [];
  for (const i of indicatorDefs) {
    indicators.push(await prisma.indicatorDef.upsert({ where: { key: i.key }, update: i, create: { ...i, active: true } }));
  }

  const sponsorNames = [...new Set(ACCOUNTS.map((a) => a.sponsor).filter((s): s is string => !!s))];
  const sponsorsByName = new Map<string, { id: string }>();
  for (const name of sponsorNames) {
    sponsorsByName.set(name, await prisma.sponsor.upsert({ where: { name }, update: {}, create: { name } }));
  }

  // Dropped a couple of accounts regardless of underlying score, to exercise the manual override.
  const droppedNames = new Set(["Grey Fox", "TF Vector", "Guardian Restoration Partners"]);
  // A few accounts are left completely unscored to demo the "Unscored" state.
  const unscoredNames = new Set(["AID", "Wall Works", "Ameri-Cans"]);

  const revenueRangeBySegment = { HIGH: [180_000, 480_000], MEDIUM: [60_000, 190_000], LOW: [15_000, 55_000] } as const;
  const searchesRangeBySegment = { HIGH: [3, 9], MEDIUM: [1, 5], LOW: [1, 3] } as const;

  for (let index = 0; index < ACCOUNTS.length; index++) {
    const { name, segment, sponsor } = ACCOUNTS[index];
    const owner = owners[index % owners.length];
    const [revMin, revMax] = revenueRangeBySegment[segment];
    const [searchMin, searchMax] = searchesRangeBySegment[segment];
    const ttmRevenue = Math.round((revMin + ((revMax - revMin) * ((index * 37) % 100)) / 100) / 1000) * 1000;
    const searchesCompleted = searchMin + (index % (searchMax - searchMin + 1));
    const isDropped = droppedNames.has(name);
    const isUnscored = unscoredNames.has(name);
    // Roughly half the accounts had a placement recently enough to score green on indicator 1.
    const lastPlacementDate = index % 2 === 0 ? daysAgo(20 + (index % 15)) : daysAgo(120 + index * 5);

    const account = await prisma.account.upsert({
      where: { name },
      update: {},
      create: {
        name,
        segmentKey: segment,
        ownerId: owner.id,
        sponsorId: sponsor ? sponsorsByName.get(sponsor)!.id : null,
        ttmRevenue,
        searchesCompleted,
        lastPlacementDate,
        dropped: isDropped,
        notes: null,
      },
    });

    if (isUnscored) continue;

    const pattern = PATTERNS[index % PATTERNS.length];
    const valueByIndicatorId = new Map<string, ScoreValue>();
    for (let i = 0; i < indicators.length; i++) {
      const value = pattern.values[i] ?? "MISSING";
      valueByIndicatorId.set(indicators[i].id, value);
      await prisma.indicatorScore.create({
        data: {
          accountId: account.id,
          indicatorId: indicators[i].id,
          value,
          scoredById: owner.id,
          scoredAt: daysAgo(3),
        },
      });
    }

    const health = computeHealth(indicators, valueByIndicatorId, tierDefs);
    if (health.compositeScore !== null && health.tierKey !== null) {
      await prisma.healthSnapshot.create({
        data: { accountId: account.id, compositeScore: health.compositeScore, tierKey: health.tierKey, breakdown: health.breakdown },
      });
    }
  }

  // Playbooks: segment cadence + tier-triggered intervention ("Red Account Playbook").
  await prisma.playbook.upsert({
    where: { id: "seed-playbook-low" },
    update: {},
    create: {
      id: "seed-playbook-low",
      segmentKey: "LOW",
      title: "Low-touch cadence",
      description: "Keep warm without spending much capacity.",
      tasks: {
        create: [
          { title: "90-day post-placement check-in", cadence: "post_placement_90d", offsetDays: 90, sortOrder: 0 },
          { title: "Annual relationship check-in", cadence: "annual", offsetDays: 365, sortOrder: 1 },
        ],
      },
    },
  });

  await prisma.playbook.upsert({
    where: { id: "seed-playbook-medium" },
    update: {},
    create: {
      id: "seed-playbook-medium",
      segmentKey: "MEDIUM",
      title: "Medium-touch cadence",
      description: "Standard cadence for accounts likely to run a few searches a year.",
      tasks: {
        create: [
          { title: "Semiannual executive sponsor touchpoint", cadence: "semiannual", offsetDays: 182, sortOrder: 0 },
          { title: "Re-engagement offer / promotion", cadence: "semiannual", offsetDays: 182, sortOrder: 1 },
        ],
      },
    },
  });

  await prisma.playbook.upsert({
    where: { id: "seed-playbook-high" },
    update: {},
    create: {
      id: "seed-playbook-high",
      segmentKey: "HIGH",
      title: "High-touch cadence",
      description: "Platform/sponsor accounts with high referral potential.",
      tasks: {
        create: [
          { title: "Quarterly business review", cadence: "quarterly", offsetDays: 90, sortOrder: 0 },
          { title: "Executive sponsor involvement check-in", cadence: "quarterly", offsetDays: 90, sortOrder: 1 },
          { title: "Preferred pricing / tailored outreach review", cadence: "annual", offsetDays: 365, sortOrder: 2 },
        ],
      },
    },
  });

  await prisma.playbook.upsert({
    where: { id: "seed-playbook-intervention-needs-work" },
    update: {},
    create: {
      id: "seed-playbook-intervention-needs-work",
      tierKey: "NEEDS_WORK",
      title: "Red Account Playbook — Needs Work",
      description: "Triggered when an account flips to Needs Work, regardless of segment.",
      tasks: {
        create: [
          { title: "Owner outreach call within 5 business days", cadence: "on_trigger", offsetDays: 5, sortOrder: 0 },
          { title: "Escalate to executive sponsor", cadence: "on_trigger", offsetDays: 7, sortOrder: 1 },
          { title: "Document root cause and recovery plan", cadence: "on_trigger", offsetDays: 7, sortOrder: 2 },
        ],
      },
    },
  });

  await prisma.playbook.upsert({
    where: { id: "seed-playbook-intervention-bad" },
    update: {},
    create: {
      id: "seed-playbook-intervention-bad",
      tierKey: "BAD",
      title: "Red Account Playbook — Bad",
      description: "Triggered when an account flips to Bad. Escalate immediately.",
      tasks: {
        create: [
          { title: "Owner + executive sponsor joint call within 2 business days", cadence: "on_trigger", offsetDays: 2, sortOrder: 0 },
          { title: "Recovery plan reviewed with leadership", cadence: "on_trigger", offsetDays: 5, sortOrder: 1 },
          { title: "Weekly check-in until tier improves", cadence: "on_trigger", offsetDays: 7, sortOrder: 2 },
        ],
      },
    },
  });

  // A handful of manual tasks (some overdue, some upcoming) so the dashboard has something to show.
  const someAccounts = await prisma.account.findMany({ take: 10, orderBy: { name: "asc" } });
  for (let i = 0; i < someAccounts.length; i++) {
    const account = someAccounts[i];
    const owner = owners[i % owners.length];
    await prisma.task.create({
      data: {
        accountId: account.id,
        title: i % 3 === 0 ? "Send quarterly business review deck" : "Follow up on open thread from last call",
        dueDate: i % 2 === 0 ? daysAgo(3 + i) : daysFromNow(2 + i),
        ownerId: owner.id,
      },
    });
  }

  await prisma.activityEntry.create({
    data: {
      accountId: someAccounts[0].id,
      type: "NOTE",
      content: "Seed data — sample note for demo purposes.",
      createdById: admin.id,
    },
  });

  console.log(`Seeded ${ACCOUNTS.length} accounts, ${owners.length + 1} users, 5 indicators, 4 tiers, 5 playbooks.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
