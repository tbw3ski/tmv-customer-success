/**
 * One-shot setup for the core loop's 5 fixed role-holders (sales reps: Danny,
 * Mark; client partners: Tyler, T'fani, Nick B) — there's no admin UI for
 * salesRepId/clientPartnerId/personChannelId yet, so this script is the
 * fastest path to turning the nudge system on.
 *
 * Fill in the two TODOs below, then run:
 *   npx tsx scripts/set-core-loop-roles.ts
 *
 * Safe to re-run — it's all upserts/updates, not inserts-only.
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

// TODO: fill in real emails, Slack user IDs (Slack profile → "Copy member ID"),
// and personChannelId (the standing private channel for each person — see
// .env.example "Core loop — person-channel nudges" for how to create it).
// Tyler already exists as a seeded Account Owner; this script will find and
// update that row instead of creating a duplicate if the email matches.
const PEOPLE = [
  { name: "Danny", email: "danny@themilvet.org", slackUserId: "", personChannelId: "" },
  { name: "Mark", email: "mark@themilvet.org", slackUserId: "", personChannelId: "" },
  { name: "Tyler", email: "tyler@themilvet.org", slackUserId: "", personChannelId: "" },
  { name: "T'fani", email: "tfani@themilvet.org", slackUserId: "", personChannelId: "" },
  { name: "Nick B", email: "nickb@themilvet.org", slackUserId: "", personChannelId: "" },
] as const;

// TODO: the actual per-account mapping. Account names must match exactly
// what's in the Account table (prisma/seed.ts's ACCOUNTS list, or whatever's
// live in prod by the time you run this) — unmatched names are reported and
// skipped, not silently ignored.
const ACCOUNT_ROLES: { account: string; salesRep: (typeof PEOPLE)[number]["name"]; clientPartner: (typeof PEOPLE)[number]["name"] }[] = [
  // { account: "Apex Service Partners", salesRep: "Danny", clientPartner: "Tyler" },
];

async function main() {
  const byName = new Map<string, string>(); // name -> userId

  for (const p of PEOPLE) {
    if (!p.email.trim()) {
      console.warn(`[skip] ${p.name} has no email set — edit PEOPLE in this script first`);
      continue;
    }
    const user = await prisma.user.upsert({
      where: { email: p.email },
      update: {
        slackUserId: p.slackUserId || undefined,
        personChannelId: p.personChannelId || undefined,
      },
      create: {
        name: p.name,
        email: p.email,
        passwordHash: await bcrypt.hash("changeme123", 10),
        role: "ACCOUNT_OWNER",
        slackUserId: p.slackUserId || null,
        personChannelId: p.personChannelId || null,
      },
    });
    byName.set(p.name, user.id);
    console.log(`[ok] ${p.name} -> ${user.id}${p.personChannelId ? "" : " (no personChannelId yet — nudges will no-op for them)"}`);
  }

  let updated = 0;
  let skippedAccounts = 0;
  for (const row of ACCOUNT_ROLES) {
    const salesRepId = byName.get(row.salesRep);
    const clientPartnerId = byName.get(row.clientPartner);
    if (!salesRepId || !clientPartnerId) {
      console.warn(`[skip] ${row.account}: unresolved role name`);
      continue;
    }
    const result = await prisma.account.updateMany({
      where: { name: row.account },
      data: { salesRepId, clientPartnerId },
    });
    if (result.count === 0) {
      console.warn(`[skip] ${row.account}: no matching Account row`);
      skippedAccounts++;
    } else {
      updated++;
    }
  }

  console.log(`\nDone. ${updated} accounts updated, ${skippedAccounts} unmatched.`);
  if (ACCOUNT_ROLES.length === 0) {
    console.log("ACCOUNT_ROLES is empty — fill it in to actually assign roles.");
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
