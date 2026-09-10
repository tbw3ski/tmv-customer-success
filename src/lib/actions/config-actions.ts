"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth-helpers";

export type SaveState = { error?: string; success?: boolean } | undefined;

const WEIGHT_SUM_EPSILON = 0.005;

export async function updateIndicatorWeightsAction(_prev: SaveState, formData: FormData): Promise<SaveState> {
  await requireAdmin();

  const ids = formData.getAll("indicatorId").map(String);
  const updates = ids.map((id) => ({
    id,
    label: String(formData.get(`label_${id}`) ?? ""),
    description: String(formData.get(`description_${id}`) ?? ""),
    weight: Number(formData.get(`weight_${id}`) ?? 0) / 100,
    active: formData.get(`active_${id}`) === "on",
    redDefinition: String(formData.get(`red_${id}`) ?? ""),
    yellowDefinition: String(formData.get(`yellow_${id}`) ?? ""),
    greenDefinition: String(formData.get(`green_${id}`) ?? ""),
  }));

  const activeWeightSum = updates.filter((u) => u.active).reduce((sum, u) => sum + u.weight, 0);
  const hasActive = updates.some((u) => u.active);

  if (hasActive && Math.abs(activeWeightSum - 1) > WEIGHT_SUM_EPSILON) {
    return { error: `Active indicator weights must sum to 100% (currently ${Math.round(activeWeightSum * 100)}%).` };
  }

  await prisma.$transaction(updates.map((u) => prisma.indicatorDef.update({ where: { id: u.id }, data: u })));

  revalidatePath("/config");
  revalidatePath("/");
  revalidatePath("/accounts");
  return { success: true };
}

export async function createIndicatorAction(formData: FormData) {
  await requireAdmin();
  const label = String(formData.get("label") ?? "").trim();
  if (!label) return;

  const key = label
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  const maxSort = await prisma.indicatorDef.aggregate({ _max: { sortOrder: true } });

  await prisma.indicatorDef.create({
    data: {
      key: `${key}_${Date.now()}`,
      label,
      description: (formData.get("description") as string) || null,
      weight: 0,
      active: false,
      sortOrder: (maxSort._max.sortOrder ?? 0) + 1,
    },
  });

  revalidatePath("/config");
}

export async function updateTierAction(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id"));
  await prisma.healthTierDef.update({
    where: { id },
    data: {
      label: String(formData.get("label")),
      minScore: Number(formData.get("minScore")) / 100,
      color: String(formData.get("color")),
    },
  });
  revalidatePath("/config");
  revalidatePath("/");
  revalidatePath("/accounts");
}

export async function updateSegmentAction(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id"));
  await prisma.segmentDef.update({
    where: { id },
    data: {
      label: String(formData.get("label")),
      criteriaText: String(formData.get("criteriaText")),
    },
  });
  revalidatePath("/config");
  revalidatePath("/accounts");
}

export async function createPlaybookTaskAction(formData: FormData) {
  await requireAdmin();
  const playbookId = String(formData.get("playbookId"));
  const maxSort = await prisma.playbookTask.aggregate({ where: { playbookId }, _max: { sortOrder: true } });

  await prisma.playbookTask.create({
    data: {
      playbookId,
      title: String(formData.get("title")),
      description: (formData.get("description") as string) || null,
      cadence: String(formData.get("cadence")),
      offsetDays: formData.get("offsetDays") ? Number(formData.get("offsetDays")) : null,
      sortOrder: (maxSort._max.sortOrder ?? 0) + 1,
    },
  });

  revalidatePath("/config");
  revalidatePath(`/accounts`);
}

export async function deletePlaybookTaskAction(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id"));
  await prisma.playbookTask.delete({ where: { id } });
  revalidatePath("/config");
}
