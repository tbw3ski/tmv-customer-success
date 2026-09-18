"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth-helpers";
import { generatePostPlacementTasks } from "@/lib/playbook-automation";

export async function dismissSignalAction(formData: FormData) {
  const user = await requireUser();
  const signalId = String(formData.get("signalId"));
  await prisma.pendingSignal.update({
    where: { id: signalId },
    data: { status: "DISMISSED", resolvedAt: new Date(), resolvedById: user.id },
  });
  revalidatePath("/");
}

function parseMoney(raw: string | null): number {
  if (!raw) return 0;
  const digits = raw.replace(/[^0-9.]/g, "");
  return digits ? Math.round(Number(digits)) : 0;
}

export async function confirmNewClientAction(formData: FormData) {
  const user = await requireUser();
  const signalId = String(formData.get("signalId"));

  const signal = await prisma.pendingSignal.findUniqueOrThrow({ where: { id: signalId } });
  const data = signal.parsedData as Record<string, string | null>;

  const name = String(formData.get("name") || data.companyName || "").trim();
  if (!name) return;

  const segmentKey = String(formData.get("segmentKey"));
  const ownerId = String(formData.get("ownerId"));
  const sponsorName = (formData.get("sponsorName") as string) || null;
  const ttmRevenue = parseMoney(formData.get("ttmRevenue") as string);

  let sponsorId: string | null = null;
  if (sponsorName) {
    const sponsor = await prisma.sponsor.upsert({
      where: { name: sponsorName },
      update: {},
      create: { name: sponsorName },
    });
    sponsorId = sponsor.id;
  }

  const noteLines = [
    data.role ? `Role: ${data.role}` : null,
    data.companyHQ ? `Company HQ: ${data.companyHQ}` : null,
    data.successFee ? `Success fee: ${data.successFee}` : null,
    data.retainerAmount ? `Retainer: ${data.retainerAmount}` : null,
    data.specialTerms ? `Special terms:\n${data.specialTerms}` : null,
  ].filter((line): line is string => Boolean(line));

  const account = await prisma.account.create({
    data: {
      name,
      segmentKey,
      ownerId,
      sponsorId,
      ttmRevenue,
      notes: noteLines.length > 0 ? noteLines.join("\n") : null,
    },
  });

  await prisma.activityEntry.create({
    data: {
      accountId: account.id,
      type: "NOTE",
      content: `New client confirmed from deal-closed signal${data.salesRepName ? ` (sales rep: ${data.salesRepName})` : ""}.`,
      createdById: user.id,
    },
  });

  await prisma.pendingSignal.update({
    where: { id: signalId },
    data: { status: "CONFIRMED", resolvedAt: new Date(), resolvedById: user.id, matchedAccountId: account.id },
  });

  revalidatePath("/");
  revalidatePath("/accounts");
  revalidatePath(`/accounts/${account.id}`);
}

export async function confirmPlacementAction(formData: FormData) {
  const user = await requireUser();
  const signalId = String(formData.get("signalId"));
  const accountId = String(formData.get("accountId"));
  if (!accountId) return;

  const signal = await prisma.pendingSignal.findUniqueOrThrow({ where: { id: signalId } });
  const data = signal.parsedData as Record<string, string | null>;

  const startDateRaw = (formData.get("startDate") as string) || data.startDate;
  const placementDate = startDateRaw ? new Date(startDateRaw) : new Date();

  await prisma.account.update({
    where: { id: accountId },
    data: { lastPlacementDate: placementDate, searchesCompleted: { increment: 1 } },
  });

  await prisma.activityEntry.create({
    data: {
      accountId,
      type: "NOTE",
      content: `Placement confirmed: ${data.candidateName ?? "candidate"} starting ${startDateRaw ?? "soon"}${
        data.totalCompensation ? ` — total comp ${data.totalCompensation}` : ""
      }.`,
      createdById: user.id,
    },
  });

  await generatePostPlacementTasks(accountId, placementDate);

  await prisma.pendingSignal.update({
    where: { id: signalId },
    data: { status: "CONFIRMED", resolvedAt: new Date(), resolvedById: user.id, matchedAccountId: accountId },
  });

  revalidatePath("/");
  revalidatePath("/accounts");
  revalidatePath(`/accounts/${accountId}`);
}
