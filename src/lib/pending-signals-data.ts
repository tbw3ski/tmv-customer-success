import "server-only";
import { prisma } from "@/lib/prisma";

export async function getPendingSignals() {
  return prisma.pendingSignal.findMany({
    where: { status: "PENDING" },
    include: { matchedAccount: true },
    orderBy: { createdAt: "desc" },
  });
}

export async function getPendingSignalFormOptions() {
  const [segments, owners, sponsors, accounts] = await Promise.all([
    prisma.segmentDef.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.user.findMany({ orderBy: { name: "asc" } }),
    prisma.sponsor.findMany({ orderBy: { name: "asc" } }),
    prisma.account.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return { segments, owners, sponsors, accounts };
}

function normalize(s: string): string {
  return s.toLowerCase().replace(/[.,]/g, "").trim();
}

/** "Nick Buman" -> our User "Nick", matched by whole-word first-name token, never a partial-word guess. */
export function findBestUserMatch<T extends { name: string }>(rawName: string | null, users: T[]): T | null {
  if (!rawName) return null;
  const tokens = normalize(rawName).split(/\s+/);
  return users.find((u) => tokens.includes(normalize(u.name))) ?? null;
}

export function findBestSponsorMatch<T extends { name: string }>(rawName: string | null, sponsors: T[]): T | null {
  if (!rawName) return null;
  const needle = normalize(rawName);
  return sponsors.find((s) => normalize(s.name) === needle) ?? null;
}

/**
 * "Paschal" -> our Account "Paschal Air, Plumbing and Electric". Exact match first;
 * otherwise containment in either direction, but only if exactly one account
 * qualifies — an ambiguous or absent match returns null rather than guessing,
 * since a wrong account match would misattribute a real placement.
 */
export function findBestAccountMatch<T extends { name: string }>(rawName: string | null, accounts: T[]): T | null {
  if (!rawName) return null;
  const needle = normalize(rawName);
  if (!needle) return null;

  const exact = accounts.find((a) => normalize(a.name) === needle);
  if (exact) return exact;

  const candidates = accounts.filter((a) => {
    const hay = normalize(a.name);
    return hay.includes(needle) || needle.includes(hay);
  });
  return candidates.length === 1 ? candidates[0] : null;
}
