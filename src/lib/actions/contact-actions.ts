"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth-helpers";
import { fireTasksForTriggerKey } from "@/lib/playbook-automation";
import type { ContactRoleType } from "@prisma/client";

export async function addContactAction(formData: FormData) {
  await requireUser();
  const accountId = String(formData.get("accountId"));
  await prisma.contact.create({
    data: {
      accountId,
      name: String(formData.get("name")),
      title: (formData.get("title") as string) || null,
      roleType: (formData.get("roleType") as ContactRoleType) || "OTHER",
      email: (formData.get("email") as string) || null,
      phone: (formData.get("phone") as string) || null,
      notes: (formData.get("notes") as string) || null,
    },
  });
  revalidatePath(`/accounts/${accountId}`);
}

export async function markContactDepartedAction(formData: FormData) {
  const user = await requireUser();
  const contactId = String(formData.get("contactId"));
  const accountId = String(formData.get("accountId"));

  const contact = await prisma.contact.update({
    where: { id: contactId },
    data: { departed: true, departedAt: new Date() },
  });

  await prisma.activityEntry.create({
    data: {
      accountId,
      type: "NOTE",
      content: `${contact.name}${contact.title ? ` (${contact.title})` : ""} marked as departed`,
      createdById: user.id,
    },
  });

  if (contact.roleType === "CHAMPION") {
    await fireTasksForTriggerKey(accountId, "CHAMPION_DEPARTED", `${contact.name} (champion) departed`);
  }

  revalidatePath(`/accounts/${accountId}`);
  revalidatePath("/");
}
