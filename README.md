# TMV Customer Success & Account Health

An internal dashboard for The Mil Vet to prioritize client retention and expansion: which accounts matter most, which are healthy vs. at risk, what outreach is due next, and where expansion opportunities exist.

This replaces the `TMV - Health Scoring Workshop.xlsx` spreadsheet with a real app, built around the same segmentation, health-scoring, and touch-cadence framework worked out in that spreadsheet and the leadership working session (`TMV - Customer Success Session.pptx`).

## Setup

### 1. Prerequisites

- Node.js 20.9+ (this repo was built and tested on Node 24 via `nvm`)
- A PostgreSQL database. If you don't have Postgres installed locally, the fastest path is a free database at [neon.tech](https://neon.tech) — create a project and copy its connection string.

### 2. Install

```bash
npm install
```

### 3. Configure environment

Copy `.env.example` to `.env` and fill in:

- `DATABASE_URL` — your Postgres connection string.
- `AUTH_SECRET` — generate with `openssl rand -base64 32`.

### 4. Set up the database

```bash
npx prisma migrate dev --name init
npm run db:seed
```

The seed script creates:

- 5 users: 1 Admin (`bray@themilvet.org`) and 4 Account Owners (`tyler@`, `nick@`, `julia@`, `jim@themilvet.org`), all `@themilvet.org`, password **`changeme123`** for all of them. Change these before using this anywhere but local dev.
- The 3 segments (High/Medium/Low), 4 health tiers (Excellent/OK/Needs Work/Bad), and 5 health indicators, seeded with the exact labels and weights piloted in the workshop spreadsheet's calibration sandbox.
- ~45 real TMV account names, segments, and sponsor tags pulled directly from that spreadsheet. **Revenue, dates, owners, and health scores are fabricated** — the spreadsheet's own revenue column was left blank pending a CRM export, so seed data invents plausible numbers purely to demonstrate every segment × health-tier combination.
- 5 playbooks: the three segment touch-cadences (Low/Medium/High) and two health-triggered "Red Account Playbooks" (Needs Work / Bad), matching the leadership deck's "battle rhythm" and its call for a dedicated intervention playbook.

### 5. Run it

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and sign in with any seeded user.

## Architecture

- **Next.js 16** (App Router, TypeScript, Turbopack) — deployable to Vercel as-is.
- **Prisma 6 + PostgreSQL** — see `prisma/schema.prisma`.
- **Auth.js (NextAuth v5)**, Credentials provider, JWT sessions, two roles (`ADMIN`, `ACCOUNT_OWNER`). Route protection is layered: `proxy.ts` does an optimistic cookie check on every route, and `src/lib/auth-helpers.ts` (`requireUser`/`requireAdmin`) is the actual authorization check called in every page and Server Action — this matters because Next.js layouts don't re-run on client-side navigation, so the proxy-only check isn't sufficient on its own.
- **Server Actions** (`src/lib/actions/*.ts`) for all mutations — no separate REST/API layer.
- **Tailwind CSS v4** with small hand-rolled UI primitives in `src/components/ui/` (button, card, badge) rather than the shadcn/ui CLI — same visual approach (Tailwind classes you own in-repo), without pulling in the registry tooling for a UI this small. Swap in shadcn/ui later if the component surface grows.
- No background job runner. Health-score recomputation happens synchronously on write; task generation happens on explicit user action (setting a placement date, or clicking "generate this period's tasks").

## Data model

See `prisma/schema.prisma` for the full schema. Key design decisions:

- **`IndicatorScore` and `HealthSnapshot` are append-only.** Every time someone records a score, a new row is written rather than overwriting the last one. This gives the account timeline real history ("who scored what, when") instead of a single mutable number, and it's what powers the "why did this account get this score" breakdown.
- **Segments (`SegmentDef`) and health tiers (`HealthTierDef`) are database rows, not enums.** Admins can rename labels or move thresholds from the Configuration screen without a migration. Segment assignment on an account is manual, matching how the spreadsheet worked ("Segments... are starter guesses — validate before workshop").
- **The health-scoring math lives in one pure function**: `src/lib/health-scoring.ts`. It takes the active indicator config, an account's current per-indicator values, and the tier thresholds, and returns a composite score, tier, and a full breakdown. It has no database or framework dependencies, so it's reused as-is by the request-time scoring path (`src/lib/scoring-data.ts`) and by `prisma/seed.ts`.
- **Scoring convention matches the spreadsheet exactly**: each indicator's Red/Yellow/Green value is worth 1/3, 2/3, or 1 point (not 0/0.5/1), and composite score is the weighted average.
- **Missing/uncertain data is a first-class indicator value** (`MISSING`), not a null. When an indicator is missing, it's excluded from the composite and the remaining active indicators' weights are renormalized to sum to 100% — an account isn't penalized for a gap in data collection, but the UI does flag which indicators are missing.
- **"Dropped" is a manual override, not a computed tier.** `Account.dropped` always wins over whatever the score-driven tier would be — this matches the spreadsheet's "Dropped Relationship" flag exactly.
- **Playbooks are keyed by segment and/or health tier.** A playbook with only `segmentKey` set is a routine touch-cadence (quarterly business reviews, etc.). A playbook with only `tierKey` set is an intervention playbook — e.g. the "Red Account Playbook" the leadership deck calls for, triggered when *any* account (regardless of segment) flips to Needs Work or Bad.

## Health scoring: current configuration

The 5 indicators shipped in seed data are the ones actually piloted (with real weights) in the spreadsheet's calibration sandbox — not the full 10-item brainstorm, which never got voted/weighted. R/Y/G threshold definitions for each indicator ship **blank and editable** in Configuration, because the spreadsheet never filled those in either; the team still needs to define them. The Configuration screen shows the deck's 7-criteria test for a good leading indicator (binary, measurable, ubiquitous, matters, leading not lagging, time-bounded, actionable) as a reminder while editing.

| Indicator | Weight |
|---|---|
| Placement in last 6 weeks | 40% |
| Company actively hiring for roles TMV can fill | 20% |
| Fundraising or M&A announcement (last 6 months) | 20% |
| NPS > 70 from last search | 10% |
| Open 5th slot (placeholder) | 10% |

Health tiers: **Excellent** (≥98%), **OK** (≥70%), **Needs Work** (≥55%), **Bad** (<55%), plus the manual **Dropped** override.

All of the above — indicators, weights, definitions, tier thresholds, segment labels/criteria, and playbook tasks — are editable from `/config` (Admin only) without a code change.

## Integration roadmap

The MVP uses manual entry and CSV import only. The data model is shaped so each future integration has an obvious place to land:

| Integration | Lands in |
|---|---|
| CRM (account/contact sync) | `Account` fields (revenue, searches, sponsor), replacing manual edits/CSV import |
| Email & Slack sweep | `ActivityEntry` (types `EMAIL`, `SLACK`), and eventually auto-populating relevant `IndicatorScore` values (e.g. engagement recency) |
| Client surveys (NPS, sentiment) | `IndicatorScore` for survey-derived indicators (e.g. "NPS > 70") |
| Call recordings / meeting notes | `ActivityEntry` (type `MEETING`), and as a future source for AI-assisted indicator scoring proposals (per the leadership deck: "AI proposes weekly score changes from activity data, the owner approves") |
| Automated structured pings ("did you do your 90-day follow-up?") | `Task` generation already exists (`generatePostPlacementTasks`, `generatePlaybookTasksAction`); wiring these to email/Slack notifications is the next step once an outbound integration exists |

## Core loop

A minimal, parallel ownership/notification model, added on top of the scoring
engine above rather than replacing it (that stays live and untouched):

- **Three roles per account**, all nullable during rollout: `Account.owner`
  (the existing originator), `Account.salesRep`, `Account.clientPartner`.
  Only the sales rep and client partner get pinged — the owner field's
  meaning is unchanged.
- **`Account.status`** (`ACTIVE` / `DORMANT` / `LOST` / `REVIEW`) — a manual
  field, independent of the computed health tier/lifecycle stage. This is
  what a status-only summary view should read, not the score.
- **Person-channels, not DMs**: each of the fixed set of people who ever hold
  a sales-rep/client-partner role gets one standing private Slack channel
  (app bot + Bray + that person), set once via `User.personChannelId`. See
  `scripts/set-core-loop-roles.ts` for a one-shot way to wire up the 5
  current role-holders (Danny/Mark as sales reps; Tyler/T'fani/Nick B as
  client partners) and assign accounts to them — there's no admin UI for
  this yet, intentionally, since it's a one-time setup, not a recurring edit.
- **Due-today nudges** (`/api/cron/core-loop-nudges`, `src/lib/core-loop-automation.ts`):
  for every OPEN task due *today* (not after it's overdue), posts into the
  sales rep's and client partner's channel with Done / Snooze 3 days / Other
  buttons. "Other" opens a Slack modal for a free-text update instead of
  changing the due date or status.
  - It reuses the existing `Task` model's `nudgeSentAt`/`slackChannelId`/`slackMessageTs`
    fields and the existing `/api/slack/interactions` route (extended, not
    replaced — the original `task_mark_done`/`task_snooze` owner-DM actions
    from Phase B still work exactly as before).
- **Monday weekly look-ahead** (`/api/cron/weekly-lookahead`): one read-only
  message per person previewing every OPEN task due in the next 7 days
  across their accounts. No buttons — this is a preview, not a nudge.
- **Note on Vercel Hobby plan cron limits**: this adds two cron jobs to the
  one that already existed (3 total). Hobby accounts are capped at 2 cron
  jobs — if this is still on Hobby, either upgrade or fold
  `core-loop-nudges` into the existing `/api/cron/daily` handler.

What the core loop deliberately does **not** touch: health scoring, segments,
tiers, playbooks, and the Loxo/Lightfield monitoring design stay exactly as
documented above and in the planning doc — all deferred, none deleted.

## What's intentionally out of scope for this MVP

- No email/Slack notifications — tasks and reminders surface in-app only. *(Superseded in part by the core loop above — Slack outreach-draft nudges, button responses, due-today nudges, and the weekly look-ahead are now live when `SLACK_BOT_TOKEN`/`SLACK_SIGNING_SECRET` are set.)*
- No background job runner — scoring recomputes synchronously on write; recurring task generation is a manual "generate this period's tasks" action rather than a scheduled job.
- No CSV import for indicator scores — only for account records. Scores are entered in-app.
- Auth is deliberately simple (email/password, 2 roles) — no SSO, no per-account permission scoping beyond Admin vs. Account Owner.
