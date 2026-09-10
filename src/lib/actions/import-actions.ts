"use server";

import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth-helpers";
import { parseCsv, csvRowsToObjects } from "@/lib/csv";
import { revalidatePath } from "next/cache";

export const IMPORT_COLUMNS = [
  "Account Name",
  "Segment",
  "Owner Email",
  "Sponsor",
  "TTM Revenue",
  "Searches Completed",
  "Last Placement Date",
  "Notes",
] as const;

export type ImportRowResult = {
  row: Record<string, string>;
  errors: string[];
};

export type ImportPreviewState =
  | {
      csvText: string;
      results: ImportRowResult[];
      committed?: boolean;
    }
  | undefined;

async function validateRows(rows: Record<string, string>[]): Promise<ImportRowResult[]> {
  const [segments, owners] = await Promise.all([prisma.segmentDef.findMany(), prisma.user.findMany()]);
  const segmentKeys = new Set(segments.map((s) => s.key));
  const ownerEmails = new Map(owners.map((o) => [o.email.toLowerCase(), o]));

  return rows.map((row) => {
    const errors: string[] = [];
    if (!row["Account Name"]?.trim()) errors.push("Account Name is required.");
    const segmentKey = row["Segment"]?.trim().toUpperCase();
    if (!segmentKey || !segmentKeys.has(segmentKey)) {
      errors.push(`Segment must be one of: ${[...segmentKeys].join(", ")}.`);
    }
    const ownerEmail = row["Owner Email"]?.trim().toLowerCase();
    if (!ownerEmail || !ownerEmails.has(ownerEmail)) {
      errors.push("Owner Email must match an existing user.");
    }
    if (row["TTM Revenue"] && Number.isNaN(Number(row["TTM Revenue"]))) {
      errors.push("TTM Revenue must be a number.");
    }
    if (row["Last Placement Date"] && Number.isNaN(Date.parse(row["Last Placement Date"]))) {
      errors.push("Last Placement Date must be a valid date (YYYY-MM-DD).");
    }
    return { row, errors };
  });
}

export async function previewImportAction(_prev: ImportPreviewState, formData: FormData): Promise<ImportPreviewState> {
  await requireAdmin();

  const file = formData.get("file") as File | null;
  const pasted = formData.get("csvText") as string | null;
  const csvText = file && file.size > 0 ? await file.text() : (pasted ?? "");

  if (!csvText.trim()) {
    return { csvText: "", results: [] };
  }

  const objects = csvRowsToObjects(parseCsv(csvText));
  const results = await validateRows(objects);
  return { csvText, results };
}

export async function commitImportAction(_prev: ImportPreviewState, formData: FormData): Promise<ImportPreviewState> {
  await requireAdmin();
  const csvText = String(formData.get("csvText") ?? "");
  const objects = csvRowsToObjects(parseCsv(csvText));
  const results = await validateRows(objects);

  if (results.some((r) => r.errors.length > 0)) {
    return { csvText, results };
  }

  const owners = await prisma.user.findMany();
  const ownerByEmail = new Map(owners.map((o) => [o.email.toLowerCase(), o]));

  for (const { row } of results) {
    let sponsorId: string | undefined;
    const sponsorName = row["Sponsor"]?.trim();
    if (sponsorName) {
      const sponsor = await prisma.sponsor.upsert({
        where: { name: sponsorName },
        update: {},
        create: { name: sponsorName },
      });
      sponsorId = sponsor.id;
    }

    const owner = ownerByEmail.get(row["Owner Email"].trim().toLowerCase())!;
    const data = {
      segmentKey: row["Segment"].trim().toUpperCase(),
      ownerId: owner.id,
      sponsorId,
      ttmRevenue: row["TTM Revenue"] ? Number(row["TTM Revenue"]) : 0,
      searchesCompleted: row["Searches Completed"] ? Number(row["Searches Completed"]) : 0,
      lastPlacementDate: row["Last Placement Date"] ? new Date(row["Last Placement Date"]) : null,
      notes: row["Notes"] || null,
    };

    await prisma.account.upsert({
      where: { name: row["Account Name"].trim() },
      update: data,
      create: { name: row["Account Name"].trim(), ...data },
    });
  }

  revalidatePath("/accounts");
  revalidatePath("/");
  return { csvText, results, committed: true };
}
