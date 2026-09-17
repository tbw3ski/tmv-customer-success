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
  // (Multi-threaded engagement). Champion departure is no longer modeled as a
  // scored indicator — it's a real Contact record (see CONTACT_NAMES below)
  // whose departure fires the CHAMPION_DEPARTED event trigger directly.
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

  const scoredIndicators = indicators;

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
  // Contact is seeded already departed, which should fire the
  // CHAMPION_DEPARTED escalation task (see the demo block after playbooks).
  const championDepartureName = "Any Hour Group";

  // Fabricated stakeholder names (TMV's source spreadsheet had no contact-level
  // data) — cycled to give every account a named champion, and roughly a third
  // a second contact, so drafted outreach and lifecycle indicators have a real
  // person to reference instead of an abstract flag.
  const FIRST_NAMES = ["Alex", "Jordan", "Taylor", "Morgan", "Casey", "Riley", "Jamie", "Drew", "Cameron", "Sydney", "Reese", "Skyler", "Peyton", "Dakota", "Rowan", "Emerson", "Finley", "Hayden", "Kendall", "Parker"];
  const LAST_NAMES = ["Bennett", "Foster", "Hayes", "Coleman", "Reyes", "Bishop", "Sawyer", "Nash", "Whitfield", "Doyle", "Marsh", "Pruitt", "Quinn", "Vance", "Weller", "Holt", "Byrne", "Cross", "Dunn", "Ellis"];
  const CHAMPION_TITLES = ["VP of Operations", "COO", "General Manager", "Director of People", "Head of Talent"];
  const SECOND_CONTACT_ROLES = ["ECONOMIC_BUYER", "HIRING_MANAGER"] as const;
  const SECOND_CONTACT_TITLES: Record<(typeof SECOND_CONTACT_ROLES)[number], string> = {
    ECONOMIC_BUYER: "CFO",
    HIRING_MANAGER: "Hiring Manager",
  };

  const accountByName = new Map<string, { id: string; ownerId: string }>();

  const revenueRangeBySegment = { STRATEGIC: [180_000, 480_000], HIGH_POTENTIAL: [60_000, 190_000], RUN_RATE: [15_000, 55_000] } as const;
  const searchesRangeBySegment = { STRATEGIC: [3, 9], HIGH_POTENTIAL: [1, 5], RUN_RATE: [1, 3] } as const;
  const activeSearchesBySegment = { STRATEGIC: [0, 3], HIGH_POTENTIAL: [0, 2], RUN_RATE: [0, 1] } as const;

  for (let index = 0; index < ACCOUNTS.length; index++) {
    const { name, segment, sponsor } = ACCOUNTS[index];
    const owner = owners[index % owners.length];
    const [revMin, revMax] = revenueRangeBySegment[segment];
    const [searchMin, searchMax] = searchesRangeBySegment[segment];
    const ttmRevenue = Math.round((revMin + ((revMax - revMin) * ((index * 37) % 100)) / 100) / 1000) * 1000;
    const searchesCompleted = searchMin + (index % (searchMax - searchMin + 1));
    const [activeMin, activeMax] = activeSearchesBySegment[segment];
    const activeSearches = activeMin + (index % (activeMax - activeMin + 1));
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
        activeSearches,
        lastPlacementDate,
        dropped: isDropped,
        notes: null,
      },
    });
    accountByName.set(name, { id: account.id, ownerId: owner.id });

    const isChampionDepartureDemo = name === championDepartureName;
    const championName = `${FIRST_NAMES[index % FIRST_NAMES.length]} ${LAST_NAMES[(index * 3) % LAST_NAMES.length]}`;
    await prisma.contact.create({
      data: {
        accountId: account.id,
        name: championName,
        title: CHAMPION_TITLES[index % CHAMPION_TITLES.length],
        roleType: "CHAMPION",
        email: `${championName.toLowerCase().replace(" ", ".")}@${name.toLowerCase().replace(/[^a-z0-9]+/g, "")}.example.com`,
        departed: isChampionDepartureDemo,
        departedAt: isChampionDepartureDemo ? daysAgo(10) : null,
      },
    });
    if (index % 3 === 0) {
      const secondRole = SECOND_CONTACT_ROLES[index % SECOND_CONTACT_ROLES.length];
      const secondName = `${FIRST_NAMES[(index + 7) % FIRST_NAMES.length]} ${LAST_NAMES[(index + 11) % LAST_NAMES.length]}`;
      await prisma.contact.create({
        data: {
          accountId: account.id,
          name: secondName,
          title: SECOND_CONTACT_TITLES[secondRole],
          roleType: secondRole,
        },
      });
    }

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

  // Superseded by the segment × tier matrix below — delete so an account doesn't match
  // both the old one-size-fits-all intervention and its new segment-specific replacement.
  await prisma.playbook.deleteMany({
    where: { id: { in: ["seed-playbook-intervention-needs-work", "seed-playbook-intervention-bad"] } },
  });

  // Segment × tier intervention matrix (per Matt's "TheMilVet Client Health Console"
  // prototype) — a distinct play per segment per health band, not one-size-fits-all.
  // "Green" is one story per segment but seeded as two Playbook rows (Excellent + OK)
  // since our real tier system splits what Matt's 3-band model called "Green" — the
  // account-matching query in accounts-data.ts treats each row as segment AND tier,
  // so an account only ever sees the row for its actual current tier.
  type SegmentTierPlay = {
    segment: "STRATEGIC" | "HIGH_POTENTIAL" | "RUN_RATE";
    band: "BAD" | "NEEDS_WORK" | "GREEN";
    title: string;
    description: string;
    tasks: { title: string; description?: string; offsetDays: number }[];
  };

  const SEGMENT_TIER_PLAYS: SegmentTierPlay[] = [
    {
      segment: "STRATEGIC",
      band: "BAD",
      title: "Strategic — Executive Recovery",
      description: "Sponsor-backed platform account in the Bad tier. SLA: owner and executive sponsor engaged within 48 hours.",
      tasks: [
        { title: "Stop the clock", description: "Owner calls the economic buyer within 48 hours. No email, no calendar link — the call is to listen, not to present.", offsetDays: 2 },
        { title: "Write the root cause before the meeting", description: "One page: what we committed, what we delivered, where the gap opened, with delivery data attached. Circulated internally first.", offsetDays: 3 },
        { title: "Bring a plan, not a discussion", description: "Named actions, named dates, named people. Present it; don't workshop it on the call.", offsetDays: 5 },
        { title: "Hold the sponsor back", description: "Don't surface the problem to the PE sponsor until the client-side relationship is stable — recovering with the client first protects the ecosystem.", offsetDays: 5 },
        { title: "Written status every Friday for 6 weeks", description: "Short, factual, sent whether or not there's progress.", offsetDays: 7 },
        { title: "Commercial gesture only with leadership approval", description: "Fee concessions are a leadership decision, never an owner's.", offsetDays: 7 },
      ],
    },
    {
      segment: "STRATEGIC",
      band: "NEEDS_WORK",
      title: "Strategic — Re-thread and Prove",
      description: "SLA: first action inside 7 days.",
      tasks: [
        { title: "Map the org and find the gap", description: "Who have we never met? Target one named person in a different function.", offsetDays: 3 },
        { title: "Send something unsolicited and useful", description: "Compensation data for the roles they're hiring, or a market read on their sector — no ask attached.", offsetDays: 5 },
        { title: "Book a roadmap conversation, not a check-in", description: "The question is what the next 12 months of leadership hiring looks like.", offsetDays: 7 },
        { title: "Use the sponsor relationship sideways", description: "Ask for one introduction into a sister portfolio company — creates value without pressing the wobbling account.", offsetDays: 7 },
      ],
    },
    {
      segment: "STRATEGIC",
      band: "GREEN",
      title: "Strategic — Ecosystem Expansion",
      description: "SLA: runs inside the current quarter.",
      tasks: [
        { title: "Ask for the portfolio, by name", description: "Arrive with 3 named sister companies and ask for warm introductions to each.", offsetDays: 30 },
        { title: "Convert the relationship into an asset", description: "Reference call, written case study, or a sponsor-facing result summary.", offsetDays: 45 },
        { title: "Propose the second function", description: "If we've placed operations, go after finance or commercial — widen before you deepen.", offsetDays: 60 },
        { title: "Run the sponsor-level review", description: "Platform roadmap, not account review — talk about their next 3 acquisitions.", offsetDays: 75 },
      ],
    },
    {
      segment: "HIGH_POTENTIAL",
      band: "BAD",
      title: "High Potential — Diagnose and Reset",
      description: "SLA: owner call within 72 hours.",
      tasks: [
        { title: "One direct call with one question", description: "What went wrong. Then stop talking.", offsetDays: 3 },
        { title: "Pull the delivery record first", description: "Time to first slate, submit-to-interview ratio, fallback rate — know the answer before they give it.", offsetDays: 3 },
        { title: "Send one written reset proposal", description: "A single page with what changes on our side. Not a rebuttal.", offsetDays: 5 },
        { title: "Go one level up", description: "If the hiring manager has disengaged, request 15 minutes with their leader.", offsetDays: 10 },
        { title: "Set a stop", description: "No response after 14 days and two attempts: executive sponsor makes one touch, then the account moves to Run Rate nurture. Record a reason code.", offsetDays: 14 },
      ],
    },
    {
      segment: "HIGH_POTENTIAL",
      band: "NEEDS_WORK",
      title: "High Potential — Earn the Next Search",
      description: "SLA: first action inside 14 days.",
      tasks: [
        { title: "Lead with market data", description: "Send what their roles are paying right now — it gets opened; a check-in doesn't.", offsetDays: 5 },
        { title: "Find the requisition we weren't given", description: "Check their careers page and job boards, then ask about a specific role by title.", offsetDays: 10 },
        { title: "Ask the roadmap question directly", description: "What's next, and when.", offsetDays: 14 },
        { title: "Add a second contact", description: "One introduction, in a different function, requested explicitly.", offsetDays: 14 },
      ],
    },
    {
      segment: "HIGH_POTENTIAL",
      band: "GREEN",
      title: "High Potential — Promote or Deepen",
      description: "SLA: reviewed at the quarterly cycle.",
      tasks: [
        { title: "Run the promotion test", description: "Sponsor-backed, multi-site, or acquisitive? If yes, propose reclassification to Strategic and the workload that comes with it.", offsetDays: 30 },
        { title: "Ask for the reference now, while delivery is fresh", description: "This is the cheapest asset in the book.", offsetDays: 30 },
        { title: "Propose a second function or a second geography", offsetDays: 60 },
        { title: "Open the two-search conversation", description: "Commit volume, receive priority.", offsetDays: 75 },
      ],
    },
    {
      segment: "RUN_RATE",
      band: "BAD",
      title: "Run Rate — Close Cleanly or Let Go",
      description: "SLA: resolved inside 30 days, capped at 30 minutes of owner time per quarter.",
      tasks: [
        { title: "One call, not a sequence", description: "Direct dial — email has already failed by this point.", offsetDays: 5 },
        { title: "Two attempts over 14 days, then stop", description: "Mark the account Dormant, not Dropped — dormant accounts still receive nurture; dropped accounts don't.", offsetDays: 14 },
        { title: "Record a reason code", description: "Price, delivery, champion left, no further need, or went in-house.", offsetDays: 30 },
      ],
    },
    {
      segment: "RUN_RATE",
      band: "NEEDS_WORK",
      title: "Run Rate — Low-Cost Nurture",
      description: "SLA: automated, no scheduled owner time — owner acts only on exceptions.",
      tasks: [
        { title: "Newsletter and market data only", description: "Mass send, no personalization cost.", offsetDays: 14 },
        { title: "Twice-yearly reactivation outreach", description: "Templated, sent from the owner's address.", offsetDays: 90 },
        { title: "Let the triggers do the work", description: "Automated monitoring for funding, acquisition, and executive-departure events.", offsetDays: 30 },
      ],
    },
    {
      segment: "RUN_RATE",
      band: "GREEN",
      title: "Run Rate — Harvest and Screen",
      description: "SLA: one touch per quarter.",
      tasks: [
        { title: "Ask for the review or reference", description: "A satisfied small client is the cheapest source of credibility we have.", offsetDays: 30 },
        { title: "Run the promotion screen", description: "Has the company been acquired, taken capital, or doubled headcount? If so, it's no longer Run Rate.", offsetDays: 60 },
        { title: "Reactivate on the trigger, not the calendar", offsetDays: 90 },
      ],
    },
  ];

  const GREEN_TIER_KEYS = ["EXCELLENT", "OK"] as const;
  for (const play of SEGMENT_TIER_PLAYS) {
    const tierKeys: readonly string[] = play.band === "GREEN" ? GREEN_TIER_KEYS : [play.band];
    for (const tierKey of tierKeys) {
      const id = `seed-playbook-${play.segment.toLowerCase()}-${tierKey.toLowerCase()}`;
      await prisma.playbook.upsert({
        where: { id },
        update: {},
        create: {
          id,
          segmentKey: play.segment,
          tierKey,
          title: play.title,
          description: play.description,
          tasks: {
            create: play.tasks.map((t, i) => ({
              title: t.title,
              description: t.description ?? null,
              cadence: "on_trigger",
              offsetDays: t.offsetDays,
              sortOrder: i,
            })),
          },
        },
      });
    }
  }

  // Event-triggered playbook: not scoped to a segment or tier — fires the
  // moment a Contact with roleType CHAMPION is marked departed on any account
  // (see markContactDepartedAction / fireTasksForTriggerKey).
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
            triggerKey: "CHAMPION_DEPARTED",
            requiresOutreachDraft: true,
            sortOrder: 0,
          },
        ],
      },
    },
  });

  // Signal-triggered escalations — indicator-level Red grades (finer-grained than a
  // tier flip: these fire on ONE indicator going Red, independent of the account's
  // overall tier) plus the SCORE_FALLING named event (see checkFallingScore in
  // playbook-automation.ts, run daily — fires when the composite drops 15+ points
  // between two consecutive snapshots, regardless of tier).
  await prisma.playbook.upsert({
    where: { id: "seed-playbook-signal-escalations" },
    update: {},
    create: {
      id: "seed-playbook-signal-escalations",
      title: "Signal-Triggered Escalations",
      description: "Fires the moment a single indicator grades Red, or the composite falls sharply in one cycle — independent of overall tier or segment.",
      tasks: {
        create: [
          {
            title: "Ask about the specific role by title",
            description: "Confirm whether it's a role we should be running, and get briefed on it directly.",
            cadence: "on_trigger",
            offsetDays: 7,
            triggerKey: "LIVE_DEMAND",
            triggerValue: "RED",
            sortOrder: 0,
          },
          {
            title: "Send a specific, useful piece of information",
            description: "Not a check-in — market data, a candidate lead, or a relevant intro for a second contact.",
            cadence: "on_trigger",
            offsetDays: 7,
            triggerKey: "MULTI_THREADED_ENGAGEMENT",
            triggerValue: "RED",
            sortOrder: 1,
          },
          {
            title: "Escalate the relationship, not just the score",
            description: "Low or stale advocacy caps momentum — treat this account like Yellow even if the composite still reads healthy.",
            cadence: "on_trigger",
            offsetDays: 2,
            triggerKey: "CLIENT_ADVOCACY",
            triggerValue: "RED",
            sortOrder: 2,
          },
          {
            title: "Document the drop",
            description: "Composite fell 15+ points in one grading cycle — write a two-line explanation in the account record. A falling account outranks a stable one in the queue regardless of tier.",
            cadence: "on_trigger",
            offsetDays: 2,
            triggerKey: "SCORE_FALLING",
            sortOrder: 3,
          },
        ],
      },
    },
  });

  // Expansion-signal response — the mirror image of an escalation: fires on a
  // POSITIVE grade (Green), not a Red one, via the same triggerKey/triggerValue mechanism.
  await prisma.playbook.upsert({
    where: { id: "seed-playbook-expansion-signal" },
    update: {},
    create: {
      id: "seed-playbook-expansion-signal",
      title: "Expansion Signal Response",
      description: "Fires the moment a fundraise, acquisition, or new platform is graded Green — a proactive expansion play, not a fix.",
      tasks: {
        create: [
          {
            title: "Send a congratulations note",
            description: "Follow up within a week with a specific question about leadership hiring plans tied to the transaction.",
            cadence: "on_trigger",
            offsetDays: 7,
            triggerKey: "EXPANSION_TRIGGER_EVENT",
            triggerValue: "GREEN",
            sortOrder: 0,
          },
        ],
      },
    },
  });

  // Lifecycle-scoped playbooks (third OR-matched Playbook dimension alongside
  // segment/tier) — routine cadences for accounts in a specific lifecycle stage,
  // independent of segment or health tier. See src/lib/lifecycle.ts.
  await prisma.playbook.upsert({
    where: { id: "seed-playbook-new-client-onboarding" },
    update: {},
    create: {
      id: "seed-playbook-new-client-onboarding",
      lifecycleStage: "NEW",
      title: "New Client Onboarding",
      description: "First-90-day cadence for accounts still in their initial onboarding window.",
      tasks: {
        create: [
          { title: "Kickoff call with full delivery team", cadence: "on_trigger", offsetDays: 7, sortOrder: 0 },
          { title: "Confirm intake process and expectations are documented", cadence: "on_trigger", offsetDays: 14, sortOrder: 1 },
          { title: "30-day onboarding check-in", cadence: "on_trigger", offsetDays: 30, sortOrder: 2 },
        ],
      },
    },
  });

  await prisma.playbook.upsert({
    where: { id: "seed-playbook-reengagement-push" },
    update: {},
    create: {
      id: "seed-playbook-reengagement-push",
      lifecycleStage: "WARM_QUIET",
      title: "Re-engagement Push",
      description: "For accounts with no recent placement or open search — a deliberate nudge back toward active demand.",
      tasks: {
        create: [
          {
            title: "Re-engagement outreach with a drafted note",
            cadence: "on_trigger",
            offsetDays: 5,
            requiresOutreachDraft: true,
            sortOrder: 0,
          },
          { title: "Share relevant market update or candidate lead", cadence: "on_trigger", offsetDays: 14, sortOrder: 1 },
        ],
      },
    },
  });

  // Demonstrates the event-trigger playbook layer via the real Contact path:
  // championDepartureName's champion Contact was seeded already departed
  // above, so fire the CHAMPION_DEPARTED task template directly here (seed.ts
  // uses its own PrismaClient rather than importing the "server-only" app
  // modules, so this mirrors fireTasksForTriggerKey's logic rather than
  // calling it).
  const championDepartureAccount = accountByName.get(championDepartureName)!;
  const championDepartedTemplate = await prisma.playbookTask.findFirst({ where: { triggerKey: "CHAMPION_DEPARTED" } });
  if (championDepartedTemplate) {
    await prisma.task.create({
      data: {
        accountId: championDepartureAccount.id,
        title: championDepartedTemplate.title,
        description: championDepartedTemplate.description,
        dueDate: daysFromNow(championDepartedTemplate.offsetDays ?? 3),
        ownerId: championDepartureAccount.ownerId,
        sourcePlaybookTaskId: championDepartedTemplate.id,
      },
    });
    await prisma.activityEntry.create({
      data: {
        accountId: championDepartureAccount.id,
        type: "NOTE",
        content: `Champion departure triggered escalation: ${championDepartedTemplate.title}`,
        createdById: championDepartureAccount.ownerId,
      },
    });
  }

  // A handful of forecasted expansion opportunities so the dashboard's pipeline panel has data.
  const expansionSeeds: { accountName: string; description: string; expectedRole?: string; expectedTiming?: string; likelihood: "LOW" | "MEDIUM" | "HIGH" }[] = [
    { accountName: "Apex Service Partners", description: "New platform add-on is hiring a regional GM", expectedRole: "Regional General Manager", expectedTiming: "Q1 2027", likelihood: "HIGH" },
    { accountName: "Sila Services", description: "Sponsor mentioned a second search once the current one closes", expectedTiming: "Q2 2027", likelihood: "MEDIUM" },
    { accountName: "Mosaic Service Partners", description: "Add-on acquisition expected to need a controller hire", expectedRole: "Controller", likelihood: "MEDIUM" },
    { accountName: "HavocAI", description: "Recent raise likely means a VP Sales search in the next two quarters", expectedRole: "VP of Sales", expectedTiming: "Q2 2027", likelihood: "LOW" },
  ];
  for (const seed of expansionSeeds) {
    const account = accountByName.get(seed.accountName);
    if (!account) continue;
    await prisma.expansionOpportunity.create({
      data: {
        accountId: account.id,
        description: seed.description,
        expectedRole: seed.expectedRole ?? null,
        expectedTiming: seed.expectedTiming ?? null,
        likelihood: seed.likelihood,
        createdById: admin.id,
      },
    });
  }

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

  const playbookCount = await prisma.playbook.count();
  console.log(`Seeded ${ACCOUNTS.length} accounts, ${owners.length + 1} users, ${indicators.length} indicators, 4 tiers, ${playbookCount} playbooks, contacts, and expansion opportunities.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
