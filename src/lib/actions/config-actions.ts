"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth-helpers";
import type { ScoreValue } from "@prisma/client";

export type SaveState = { error?: string; success?: boolean } | undefined;

const WEIGHT_SUM_EPSILON = 0.005;

export async function updateIndicatorWeightsAction(_prev: SaveState, formData: FormData): Promise<SaveState> {
  await requireAdmin();

  const segments = await prisma.segmentDef.findMany({ select: { key: true } });
  const indicatorIds = formData.getAll("indicatorId").map(String);

  const indicatorUpdates = indicatorIds.map((id) => ({
    id,
    label: String(formData.get(`label_${id}`) ?? ""),
    description: String(formData.get(`description_${id}`) ?? ""),
    active: formData.get(`active_${id}`) === "on",
    redDefinition: String(formData.get(`red_${id}`) ?? ""),
    yellowDefinition: String(formData.get(`yellow_${id}`) ?? ""),
    greenDefinition: String(formData.get(`green_${id}`) ?? ""),
  }));
  const activeById = new Map(indicatorUpdates.map((u) => [u.id, u.active]));

  // weightUpdates[segmentKey][indicatorId] = weight (0-1)
  const weightUpdates: { indicatorId: string; segmentKey: string; weight: number }[] = [];
  for (const segment of segments) {
    let segmentActiveSum = 0;
    for (const id of indicatorIds) {
      const weight = Number(formData.get(`weight_${id}_${segment.key}`) ?? 0) / 100;
      weightUpdates.push({ indicatorId: id, segmentKey: segment.key, weight });
      if (activeById.get(id)) segmentActiveSum += weight;
    }
    const hasActive = indicatorUpdates.some((u) => u.active);
    if (hasActive && Math.abs(segmentActiveSum - 1) > WEIGHT_SUM_EPSILON) {
      const segmentLabel = (await prisma.segmentDef.findUnique({ where: { key: segment.key } }))?.label ?? segment.key;
      return {
        error: `${segmentLabel}: active indicator weights must sum to 100% (currently ${Math.round(segmentActiveSum * 100)}%).`,
      };
    }
  }

  await prisma.$transaction([
    ...indicatorUpdates.map((u) => prisma.indicatorDef.update({ where: { id: u.id }, data: u })),
    ...weightUpdates.map((w) =>
      prisma.indicatorWeight.upsert({
        where: { indicatorId_segmentKey: { indicatorId: w.indicatorId, segmentKey: w.segmentKey } },
        update: { weight: w.weight },
        create: w,
      })
    ),
  ]);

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

  const [maxSort, segments] = await Promise.all([
    prisma.indicatorDef.aggregate({ _max: { sortOrder: true } }),
    prisma.segmentDef.findMany({ select: { key: true } }),
  ]);

  const indicator = await prisma.indicatorDef.create({
    data: {
      key: `${key}_${Date.now()}`,
      label,
      description: (formData.get("description") as string) || null,
      active: false,
      sortOrder: (maxSort._max.sortOrder ?? 0) + 1,
    },
  });

  await prisma.indicatorWeight.createMany({
    data: segments.map((s) => ({ indicatorId: indicator.id, segmentKey: s.key, weight: 0 })),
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
      triggerKey: (formData.get("triggerIndicatorKey") as string) || null,
      triggerValue: (formData.get("triggerValue") as ScoreValue) || "RED",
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
