import { PrismaClient, type ScoreValue } from "@prisma/client";
import bcrypt from "bcryptjs";
import { computeHealth } from "../src/lib/health-scoring";

const prisma = new PrismaClient();

// Real account names, segments, and sponsor tags pulled from TMV's own
// "Health Scoring Workshop" spreadsheet (Scoring Sandbox tab). Revenue,
// dates, owners, and health scores below are fabricated on top since the
// spreadsheet's own revenue column was left blank ("to be populated from
// TMV CRM") — see README.md. Segment names (Strategic/High Potential/Run
// Rate) follow the leadership deck and Matt's "TheMilVet Client Health
// Console" prototype, superseding the original High/Medium/Low naming.
const ACCOUNTS: { name: string; segment: "STRATEGIC" | "HIGH_POTENTIAL" | "RUN_RATE"; sponsor?: string }[] = [
  { name: "Ace Home Services", segment: "STRATEGIC" },
  { name: "AIC", segment: "HIGH_POTENTIAL" },
  { name: "Albers Aerospace", segment: "HIGH_POTENTIAL" },
  { name: "All Security Equipment", segment: "RUN_RATE" },
  { name: "Alta Peak (Sunvek)", segment: "HIGH_POTENTIAL" },
  { name: "Alvita Care", segment: "HIGH_POTENTIAL" },
  { name: "American Bedding Manufacturers", segment: "RUN_RATE" },
  { name: "Andersen Commercial Plumbing", segment: "STRATEGIC", sponsor: "Sun Capital" },
  { name: "AP-Networks", segment: "RUN_RATE" },
  { name: "Apex Service Partners", segment: "STRATEGIC", sponsor: "Alpine Investors" },
  { name: "Aspen Standard Wealth", segment: "HIGH_POTENTIAL" },
  { name: "Base Operations", segment: "RUN_RATE" },
  { name: "BroadTree Partners - PDI", segment: "STRATEGIC", sponsor: "BroadTree Partners" },
  { name: "Children of Fallen Patriots", segment: "RUN_RATE" },
  { name: "Cobalt", segment: "HIGH_POTENTIAL" },
  { name: "Dane Equity", segment: "HIGH_POTENTIAL" },
  { name: "Grey Fox", segment: "RUN_RATE" },
  { name: "Guardian Restoration Partners", segment: "STRATEGIC" },
  { name: "HavocAI", segment: "HIGH_POTENTIAL" },
  { name: "HurtVet", segment: "RUN_RATE" },
  { name: "Legacy Service Partners", segment: "STRATEGIC" },
  { name: "MDAlly", segment: "HIGH_POTENTIAL" },
  { name: "Mosaic Service Partners", segment: "STRATEGIC", sponsor: "Alpine Investors" },
  { name: "Oakline Properties", segment: "HIGH_POTENTIAL" },
  { name: "Paschal Air, Plumbing and Electric", segment: "HIGH_POTENTIAL" },
  { name: "PSC - Pacific Southwest Container", segment: "HIGH_POTENTIAL" },
  { name: "PSG - CnC Fence", segment: "STRATEGIC", sponsor: "PSG (Providence Strategic Growth)" },
  { name: "RADICL", segment: "HIGH_POTENTIAL" },
  { name: "Rogall+Co", segment: "HIGH_POTENTIAL" },
  { name: "Sanders & Johnson", segment: "RUN_RATE" },
  { name: "Sila Services", segment: "STRATEGIC" },
  { name: "Smile Brands", segment: "STRATEGIC" },
  { name: "TF Vector", segment: "HIGH_POTENTIAL" },
  { name: "Total Apartment Solutions - Dallas, Turns", segment: "HIGH_POTENTIAL" },
  { name: "Trivest Equity Partners - PoolTek", segment: "STRATEGIC", sponsor: "Trivest Partners" },
  { name: "Vale Concepts", segment: "RUN_RATE" },
  { name: "Vector", segment: "HIGH_POTENTIAL" },
  { name: "Vertex Service Partners", segment: "STRATEGIC" },
  { name: "Any Hour Group", segment: "STRATEGIC" },
  { name: "E-J Electric", segment: "HIGH_POTENTIAL" },
  { name: "Gladius Christi", segment: "RUN_RATE" },
  { name: "Madison Air", segment: "HIGH_POTENTIAL" },
  { name: "AID", segment: "RUN_RATE" },
  { name: "Wall Works", segment: "RUN_RATE" },
  { name: "Ameri-Cans", segment: "RUN_RATE" },
];

// Score patterns (R/Y/G/MISSING for the 6 scored indicators, in sortOrder),
// cycled across accounts so every segment sees a spread of tiers under the
// new 0-100 (R=0, Y=0.5, G=1) scoring convention.
const PATTERNS: { name: string; values: ScoreValue[] }[] = [
  { name: "excellent", values: ["GREEN", "GREEN", "GREEN", "GREEN", "GREEN", "GREEN"] },
  { name: "ok-high", values: ["GREEN", "GREEN", "GREEN", "YELLOW", "GREEN", "YELLOW"] },
  { name: "ok-low", values: ["YELLOW", "GREEN", "YELLOW", "YELLOW", "GREEN", "YELLOW"] },
  { name: "needs-work", values: ["YELLOW", "RED", "YELLOW", "GREEN", "YELLOW", "RED"] },
  { name: "needs-work-2", values: ["RED", "YELLOW", "GREEN", "YELLOW", "RED", "YELLOW"] },
  { name: "bad", values: ["RED", "RED", "YELLOW", "YELLOW", "RED", "RED"] },
  { name: "bad-2", values: ["RED", "RED", "RED", "RED", "RED", "RED"] },
  { name: "missing-mix", values: ["YELLOW", "MISSING", "GREEN", "YELLOW", "MISSING", "GREEN"] },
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
    {
      key: "STRATEGIC",
      label: "Strategic",
      sortOrder: 0,
      criteriaText: "Platform or sponsor accounts with high referral potential into sister portfolio companies.",
    },
    {
      key: "HIGH_POTENTIAL",
      label: "High Potential",
      sortOrder: 1,
      criteriaText: "Standalone clients with high follow-on potential but no sponsor ecosystem.",
    },
    {
      key: "RUN_RATE",
      label: "Run Rate",
      sortOrder: 2,
      criteriaText: "Small, single-search clients with low repeat probability — keep warm for re-engagement.",
    },
  ];
  for (const s of segmentDefs) {
    await prisma.segmentDef.upsert({ where: { key: s.key }, update: s, create: s });
  }

  // Recalibrated for the corrected 0-100 scale (R=0/Y=0.5/G=1) — the old
  // thresholds (98/70/55) were tuned for a scale that floored at 33, not 0.
  const tierDefs = [
    { key: "EXCELLENT", label: "Excellent", minScore: 0.9, sortOrder: 0, color: "emerald" },
    { key: "OK", label: "OK", minScore: 0.65, sortOrder: 1, color: "green" },
    { key: "NEEDS_WORK", label: "Needs Work", minScore: 0.4, sortOrder: 2, color: "amber" },
    { key: "BAD", label: "Bad", minScore: 0, sortOrder: 3, color: "red" },
  ];
  for (const t of tierDefs) {
    await prisma.healthTierDef.upsert({ where: { key: t.key }, update: t, create: t });
  }

  // Indicators reorganized around the deck's four client-health outcomes
  // (Adopted / Delivered / Positioned to renew or expand / Referenceable),
  // per Matt's "TheMilVet Client Health Console" — all 5 original workshop
  // indicators carry over (renamed/reframed) plus one new addition
  // (Multi-threaded engagement). Champion departure trigger is intentionally
  // NOT weighted into the composite (weight 0 in every segment below) — it's
  // an event-trigger flag that fires an immediate escalation task the moment
  // it grades RED, independent of the score.
  const indicatorDefs = [
    {
      key: "DELIVERY_MOMENTUM",
      label: "Delivery momentum",
      description: "A completed placement in the last 6 weeks.",
      outcome: "DELIVERED" as const,
      automatable: true,
      refreshCadence: "every 14 days",
      sortOrder: 0,
    },
    {
      key: "LIVE_DEMAND",
      label: "Live demand we can fill",
      description: "The client has open roles right now that fit TMV's search practice.",
      outcome: "POSITIONED_TO_RENEW" as const,
      automatable: true,
      refreshCadence: "every 30 days",
      sortOrder: 1,
    },
    {
      key: "EXPANSION_TRIGGER_EVENT",
      label: "Expansion trigger event",
      description: "A fundraise, acquisition, or new platform announced in the last 6 months.",
      outcome: "POSITIONED_TO_RENEW" as const,
      automatable: true,
      refreshCadence: "every 30 days",
      sortOrder: 2,
    },
    {
      key: "CLIENT_ADVOCACY",
      label: "Client advocacy",
      description: "Would this client recommend us, and have we asked recently?",
      outcome: "REFERENCEABLE" as const,
      automatable: false,
      refreshCadence: "every 180 days",
      redDefinition: "NPS below 50, or never captured",
      yellowDefinition: "NPS 50-69, or a score captured 6-12 months ago",
      greenDefinition: "NPS of 70 or higher, captured within the last 12 months",
      sortOrder: 3,
    },
    {
      key: "BUSINESS_TRAJECTORY",
      label: "Business trajectory",
      description: "Directionally, is this client's business growing, flat, or shrinking?",
      outcome: "POSITIONED_TO_RENEW" as const,
      automatable: true,
      refreshCadence: "every 30 days",
      sortOrder: 4,
    },
    {
      key: "MULTI_THREADED_ENGAGEMENT",
      label: "Multi-threaded engagement",
      description: "Are we in live two-way contact with more than one person at the client?",
      outcome: "ADOPTED" as const,
      automatable: true,
      refreshCadence: "every 14 days",
      sortOrder: 5,
    },
    {
      key: "CHAMPION_DEPARTURE_TRIGGER",
      label: "Champion departure trigger",
      description: "Has our named champion/contact left their role or the company? Not scored into the composite — an event trigger only.",
      outcome: "ADOPTED" as const,
      automatable: true,
      refreshCadence: "on signal",
      sortOrder: 6,
    },
  ];
  const indicators = [];
  for (const i of indicatorDefs) {
    indicators.push(await prisma.indicatorDef.upsert({ where: { key: i.key }, update: i, create: { ...i, active: true } }));
  }
  const indicatorByKey = new Map(indicators.map((i) => [i.key, i]));

  // Per-segment weights (Strategic / High Potential / Run Rate). Delivery
  // momentum is weighted lowest for Strategic and highest for Run Rate — for
  // a transactional Run Rate client a placement IS the relationship; for a
  // Strategic platform account, grading it Red for the 11 months a year no
  // search happens to be closing would be measuring a structural fact, not a
  // health problem. Best-effort starting matrix — tune via Config.
  const weightMatrix: Record<string, { STRATEGIC: number; HIGH_POTENTIAL: number; RUN_RATE: number }> = {
    DELIVERY_MOMENTUM: { STRATEGIC: 0.25, HIGH_POTENTIAL: 0.3, RUN_RATE: 0.4 },
    LIVE_DEMAND: { STRATEGIC: 0.2, HIGH_POTENTIAL: 0.25, RUN_RATE: 0.2 },
    EXPANSION_TRIGGER_EVENT: { STRATEGIC: 0.2, HIGH_POTENTIAL: 0.15, RUN_RATE: 0.1 },
    CLIENT_ADVOCACY: { STRATEGIC: 0.15, HIGH_POTENTIAL: 0.15, RUN_RATE: 0.15 },
    BUSINESS_TRAJECTORY: { STRATEGIC: 0.1, HIGH_POTENTIAL: 0.1, RUN_RATE: 0.1 },
    MULTI_THREADED_ENGAGEMENT: { STRATEGIC: 0.1, HIGH_POTENTIAL: 0.05, RUN_RATE: 0.05 },
    CHAMPION_DEPARTURE_TRIGGER: { STRATEGIC: 0, HIGH_POTENTIAL: 0, RUN_RATE: 0 },
  };
  for (const [indicatorKey, bySegment] of Object.entries(weightMatrix)) {
    const indicator = indicatorByKey.get(indicatorKey)!;
    for (const [segmentKey, weight] of Object.entries(bySegment)) {
      await prisma.indicatorWeight.upsert({
        where: { indicatorId_segmentKey: { indicatorId: indicator.id, segmentKey } },
        update: { weight },
        create: { indicatorId: indicator.id, segmentKey, weight },
      });
    }
  }

  const scoredIndicators = indicators.filter((i) => i.key !== "CHAMPION_DEPARTURE_TRIGGER");
  const championIndicator = indicatorByKey.get("CHAMPION_DEPARTURE_TRIGGER")!;

  const sponsorNames = [...new Set(ACCOUNTS.map((a) => a.sponsor).filter((s): s is string => !!s))];
  const sponsorsByName = new Map<string, { id: string }>();
  for (const name of sponsorNames) {
    sponsorsByName.set(name, await prisma.sponsor.upsert({ where: { name }, update: {}, create: { name } }));
  }

  // Dropped a couple of accounts regardless of underlying score, to exercise the manual override.
  const droppedNames = new Set(["Grey Fox", "TF Vector", "Guardian Restoration Partners"]);
  // A few accounts are left completely unscored to demo the "Unscored" state.
  const unscoredNames = new Set(["AID", "Wall Works", "Ameri-Cans"]);
  // Demonstrates the event-trigger playbook layer: this account's champion
  // departure trigger grades RED, which should fire an escalation task.
  const championDepartureName = "Any Hour Group";

  const revenueRangeBySegment = { STRATEGIC: [180_000, 480_000], HIGH_POTENTIAL: [60_000, 190_000], RUN_RATE: [15_000, 55_000] } as const;
  const searchesRangeBySegment = { STRATEGIC: [3, 9], HIGH_POTENTIAL: [1, 5], RUN_RATE: [1, 3] } as const;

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
      update: { segmentKey: segment },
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
    const weightByIndicatorId = new Map<string, number>();
    for (let i = 0; i < scoredIndicators.length; i++) {
      const value = pattern.values[i] ?? "MISSING";
      valueByIndicatorId.set(scoredIndicators[i].id, value);
      weightByIndicatorId.set(scoredIndicators[i].id, weightMatrix[scoredIndicators[i].key][segment]);
      await prisma.indicatorScore.create({
        data: { accountId: account.id, indicatorId: scoredIndicators[i].id, value, source: "manual", scoredById: owner.id, scoredAt: daysAgo(3) },
      });
    }

    const championValue: ScoreValue = name === championDepartureName ? "RED" : "GREEN";
    await prisma.indicatorScore.create({
      data: { accountId: account.id, indicatorId: championIndicator.id, value: championValue, source: "manual", scoredById: owner.id, scoredAt: daysAgo(3) },
    });

    const health = computeHealth(scoredIndicators, weightByIndicatorId, valueByIndicatorId, tierDefs);
    if (health.compositeScore !== null && health.tierKey !== null) {
      await prisma.healthSnapshot.create({
        data: { accountId: account.id, compositeScore: health.compositeScore, tierKey: health.tierKey, breakdown: health.breakdown },
      });
    }
  }

  // Playbooks: segment cadence + tier-triggered intervention ("Red Account Playbook") + event trigger.
  await prisma.playbook.upsert({
    where: { id: "seed-playbook-run-rate" },
    update: {},
    create: {
      id: "seed-playbook-run-rate",
      segmentKey: "RUN_RATE",
      title: "Run Rate cadence",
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
    where: { id: "seed-playbook-high-potential" },
    update: {},
    create: {
      id: "seed-playbook-high-potential",
      segmentKey: "HIGH_POTENTIAL",
      title: "High Potential cadence",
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
    where: { id: "seed-playbook-strategic" },
    update: {},
    create: {
      id: "seed-playbook-strategic",
      segmentKey: "STRATEGIC",
      title: "Strategic cadence",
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

  // Event-triggered playbook: not scoped to a segment or tier — fires the
  // moment Champion departure trigger grades RED on any account.
  await prisma.playbook.upsert({
    where: { id: "seed-playbook-champion-departure" },
    update: {},
    create: {
      id: "seed-playbook-champion-departure",
      title: "Champion Departure Response",
      description: "Fires immediately when the named contact leaves their role or the company, independent of segment or health tier.",
      tasks: {
        create: [
          {
            title: "Identify and reach the new decision-maker",
            cadence: "on_trigger",
            offsetDays: 3,
            triggerIndicatorKey: "CHAMPION_DEPARTURE_TRIGGER",
            sortOrder: 0,
          },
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

  console.log(`Seeded ${ACCOUNTS.length} accounts, ${owners.length + 1} users, ${indicators.length} indicators, 4 tiers, 6 playbooks.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
