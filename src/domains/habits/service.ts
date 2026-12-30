import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordActivityEvent, recordAuditEvent } from "@/lib/audit";
import { addDaysToLocalDate, getLocalDateString } from "@/lib/time/recurrence";
import { calculateHabitStats, type HabitFrequencyConfig } from "./streaks";
import type { CreateHabitInput, UpdateHabitInput, UpsertHabitEntryInput } from "./schemas";

function formatHabit(
  habit: Prisma.HabitGetPayload<{ include: { entries: true } }>,
  todayLocalDate: string,
) {
  const config = (habit.frequencyConfig ?? {}) as HabitFrequencyConfig;
  const stats = calculateHabitStats({
    todayLocalDate,
    startDate: habit.startDate,
    endDate: habit.endDate,
    frequencyType: habit.frequencyType,
    frequencyConfig: config,
    entries: habit.entries.map((e) => ({ localDate: e.localDate, status: e.status })),
  });

  const entryMap = new Map(habit.entries.map((e) => [e.localDate, e.status]));
  const heatmapStart = addDaysToLocalDate(todayLocalDate, -83); // 12 weeks (84 days)
  const heatmap: Array<{ localDate: string; status: "COMPLETED" | "SKIPPED" | "NONE" }> = [];
  for (
    let cursor = heatmapStart;
    cursor <= todayLocalDate;
    cursor = addDaysToLocalDate(cursor, 1)
  ) {
    heatmap.push({
      localDate: cursor,
      status: entryMap.get(cursor) ?? "NONE",
    });
  }

  return {
    id: habit.id,
    workspaceId: habit.workspaceId,
    title: habit.title,
    description: habit.description,
    frequencyType: habit.frequencyType,
    frequencyConfig: config,
    startDate: habit.startDate,
    endDate: habit.endDate,
    reminderTime: habit.reminderTime,
    archivedAt: habit.archivedAt ? habit.archivedAt.toISOString() : null,
    todayStatus: entryMap.get(todayLocalDate) ?? null,
    stats,
    heatmap,
    createdAt: habit.createdAt.toISOString(),
    updatedAt: habit.updatedAt.toISOString(),
  };
}

export async function listHabits(input: {
  workspaceId: string;
  timezone?: string;
  includeArchived?: boolean;
}) {
  const tz = input.timezone || "UTC";
  const todayLocalDate = getLocalDateString(new Date(), tz);
  const sinceDate = addDaysToLocalDate(todayLocalDate, -365);

  const habits = await db.habit.findMany({
    where: {
      workspaceId: input.workspaceId,
      ...(input.includeArchived ? {} : { archivedAt: null }),
    },
    include: {
      entries: {
        where: { localDate: { gte: sinceDate } },
        orderBy: { localDate: "asc" },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return {
    todayLocalDate,
    items: habits.map((h) => formatHabit(h, todayLocalDate)),
  };
}

export async function createHabit(
  workspaceId: string,
  userId: string,
  input: CreateHabitInput,
  timezone = "UTC",
) {
  const habit = await db.habit.create({
    data: {
      workspaceId,
      createdByUserId: userId,
      title: input.title,
      description: input.description ?? null,
      frequencyType: input.frequencyType,
      frequencyConfig: input.frequencyConfig as Prisma.InputJsonValue,
      startDate: input.startDate,
      endDate: input.endDate ?? null,
      reminderTime: input.reminderTime ?? null,
    },
    include: { entries: true },
  });

  await recordActivityEvent({
    workspaceId,
    actorUserId: userId,
    action: "habit.created",
    entityType: "habit",
    entityId: habit.id,
    metadata: { frequencyType: habit.frequencyType },
  });

  return formatHabit(habit, getLocalDateString(new Date(), timezone));
}

export async function updateHabit(
  workspaceId: string,
  habitId: string,
  input: UpdateHabitInput,
  timezone = "UTC",
) {
  const existing = await db.habit.findFirst({
    where: { id: habitId, workspaceId },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Habit not found.", 404);
  }

  const updated = await db.habit.update({
    where: { id: existing.id },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.frequencyType !== undefined ? { frequencyType: input.frequencyType } : {}),
      ...(input.frequencyConfig !== undefined
        ? { frequencyConfig: input.frequencyConfig as Prisma.InputJsonValue }
        : {}),
      ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
      ...(input.endDate !== undefined ? { endDate: input.endDate } : {}),
      ...(input.reminderTime !== undefined ? { reminderTime: input.reminderTime } : {}),
      ...(input.archived !== undefined ? { archivedAt: input.archived ? new Date() : null } : {}),
    },
    include: { entries: true },
  });

  return formatHabit(updated, getLocalDateString(new Date(), timezone));
}

export async function deleteHabit(
  workspaceId: string,
  userId: string,
  habitId: string,
  requestId?: string,
) {
  const existing = await db.habit.findFirst({
    where: { id: habitId, workspaceId },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Habit not found.", 404);
  }

  await db.habit.delete({ where: { id: existing.id } });

  await recordAuditEvent({
    workspaceId,
    actorUserId: userId,
    action: "habit.deleted",
    entityType: "habit",
    entityId: existing.id,
    result: "SUCCESS",
    requestId,
  });

  return { deleted: true, id: existing.id };
}

export async function upsertHabitEntry(
  workspaceId: string,
  userId: string,
  habitId: string,
  input: UpsertHabitEntryInput,
  timezone = "UTC",
) {
  const existing = await db.habit.findFirst({
    where: { id: habitId, workspaceId },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Habit not found.", 404);
  }

  if (input.status === "CLEAR") {
    await db.habitEntry.deleteMany({
      where: { habitId: existing.id, localDate: input.localDate },
    });
  } else {
    await db.habitEntry.upsert({
      where: { habitId_localDate: { habitId: existing.id, localDate: input.localDate } },
      update: { status: input.status, note: input.note ?? null },
      create: {
        habitId: existing.id,
        localDate: input.localDate,
        status: input.status,
        note: input.note ?? null,
      },
    });
  }

  const todayLocalDate = getLocalDateString(new Date(), timezone);
  const refreshed = await db.habit.findUniqueOrThrow({
    where: { id: existing.id },
    include: {
      entries: {
        where: { localDate: { gte: addDaysToLocalDate(todayLocalDate, -365) } },
        orderBy: { localDate: "asc" },
      },
    },
  });

  await recordActivityEvent({
    workspaceId,
    actorUserId: userId,
    action: "habit.entry_logged",
    entityType: "habit",
    entityId: existing.id,
    metadata: { localDate: input.localDate, status: input.status },
  });

  return formatHabit(refreshed, todayLocalDate);
}
