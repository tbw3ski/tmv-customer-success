"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth-helpers";
import type { ExpansionLikelihood, ExpansionStatus } from "@prisma/client";

export async function createExpansionOpportunityAction(formData: FormData) {
  const user = await requireUser();
  const accountId = String(formData.get("accountId"));
  await prisma.expansionOpportunity.create({
    data: {
      accountId,
      description: String(formData.get("description")),
      expectedRole: (formData.get("expectedRole") as string) || null,
      expectedTiming: (formData.get("expectedTiming") as string) || null,
      likelihood: (formData.get("likelihood") as ExpansionLikelihood) || "MEDIUM",
      createdById: user.id,
    },
  });
  revalidatePath(`/accounts/${accountId}`);
  revalidatePath("/");
}

export async function updateExpansionStatusAction(formData: FormData) {
  await requireUser();
  const id = String(formData.get("id"));
  const accountId = String(formData.get("accountId"));
  const status = String(formData.get("status")) as ExpansionStatus;

  await prisma.expansionOpportunity.update({
    where: { id },
    data: { status, closedAt: status === "OPEN" ? null : new Date() },
  });

  revalidatePath(`/accounts/${accountId}`);
  revalidatePath("/");
}
