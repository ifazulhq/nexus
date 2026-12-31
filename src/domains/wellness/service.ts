import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import type { MealType, WellnessGoalMetric, WorkoutIntensity } from "@prisma/client";

const MS_PER_DAY = 86_400_000;

function parseDate(raw: string): Date {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T00:00:00.000Z`) : new Date(raw);
  if (Number.isNaN(d.getTime())) throw new AppError("VALIDATION_ERROR", "Invalid date.", 400);
  return d;
}

function parseDateTime(raw: string): Date {
  const normalized = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(raw) ? `${raw}Z` : raw;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) throw new AppError("VALIDATION_ERROR", "Invalid date/time.", 400);
  return d;
}

export async function getWellnessSnapshot(workspaceId: string, ownerUserId: string) {
  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * MS_PER_DAY);
  const startOfUtcToday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );

  // Heightened private-by-default isolation: ALWAYS filter by both workspaceId AND ownerUserId.
  const [workouts, sleepLogs, waterLogs, meals, goals, appointments] = await Promise.all([
    db.workoutLog.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: { loggedAt: "desc" },
      take: 40,
    }),
    db.sleepLog.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: { loggedForDate: "desc" },
      take: 30,
    }),
    db.waterLog.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: { loggedAt: "desc" },
      take: 40,
    }),
    db.mealEntry.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: [{ loggedForDate: "desc" }, { createdAt: "desc" }],
      take: 40,
    }),
    db.wellnessGoal.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    db.wellnessAppointment.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: { scheduledAt: "asc" },
      take: 20,
    }),
  ]);

  const workoutMinutes7d = workouts
    .filter((w) => w.loggedAt >= sevenDaysAgo)
    .reduce((acc, w) => acc + w.durationMinutes, 0);

  const recentSleep = sleepLogs.filter((s) => s.loggedForDate >= sevenDaysAgo);
  const avgSleepHours7d =
    recentSleep.length > 0
      ? Number(
          (
            recentSleep.reduce((acc, s) => acc + Number(s.hours.toString()), 0) / recentSleep.length
          ).toFixed(1),
        )
      : null;

  const waterMlToday = waterLogs
    .filter((w) => w.loggedAt >= startOfUtcToday)
    .reduce((acc, w) => acc + w.amountMl, 0);

  return {
    workouts: workouts.map((w) => ({
      id: w.id,
      activityType: w.activityType,
      durationMinutes: w.durationMinutes,
      intensity: w.intensity,
      notes: w.notes,
      source: w.source,
      loggedAt: w.loggedAt.toISOString(),
    })),
    sleepLogs: sleepLogs.map((s) => ({
      id: s.id,
      hours: s.hours.toString(),
      quality: s.quality,
      notes: s.notes,
      source: s.source,
      loggedForDate: s.loggedForDate.toISOString(),
    })),
    waterLogs: waterLogs.map((w) => ({
      id: w.id,
      amountMl: w.amountMl,
      source: w.source,
      loggedAt: w.loggedAt.toISOString(),
    })),
    meals: meals.map((m) => ({
      id: m.id,
      mealType: m.mealType,
      description: m.description,
      notes: m.notes,
      source: m.source,
      loggedForDate: m.loggedForDate.toISOString(),
    })),
    goals: goals.map((g) => ({
      id: g.id,
      metric: g.metric,
      title: g.title,
      targetValue: g.targetValue.toString(),
      unit: g.unit,
      active: g.active,
    })),
    appointments: appointments.map((a) => ({
      id: a.id,
      title: a.title,
      providerLabel: a.providerLabel,
      scheduledAt: a.scheduledAt.toISOString(),
      timezone: a.timezone,
      notes: a.notes,
      source: a.source,
    })),
    trends: {
      workoutMinutes7d,
      avgSleepHours7d,
      waterMlToday,
      activeGoalsCount: goals.filter((g) => g.active).length,
    },
    disclaimers: {
      nonDiagnostic:
        "NEXUS Wellness is for personal self-tracking only. It does not diagnose conditions, prescribe treatment, or replace qualified healthcare clinicians.",
      healthIntegrations:
        "External health-data integrations are not configured (explicit consent is required before importing wearable or health records). All entries shown are user-entered.",
    },
  };
}

export async function createWorkoutLog(
  workspaceId: string,
  ownerUserId: string,
  input: {
    activityType: string;
    durationMinutes: number;
    intensity: WorkoutIntensity;
    notes?: string | null;
    loggedAt?: string;
  },
) {
  const row = await db.workoutLog.create({
    data: {
      workspaceId,
      ownerUserId,
      activityType: input.activityType,
      durationMinutes: input.durationMinutes,
      intensity: input.intensity,
      notes: input.notes ?? null,
      source: "user_entered",
      loggedAt: input.loggedAt ? parseDate(input.loggedAt) : new Date(),
    },
  });
  return { ...row, loggedAt: row.loggedAt.toISOString(), createdAt: row.createdAt.toISOString() };
}

export async function createSleepLog(
  workspaceId: string,
  ownerUserId: string,
  input: {
    hours: number;
    quality: number;
    notes?: string | null;
    loggedForDate?: string;
  },
) {
  const row = await db.sleepLog.create({
    data: {
      workspaceId,
      ownerUserId,
      hours: input.hours.toFixed(2),
      quality: input.quality,
      notes: input.notes ?? null,
      source: "user_entered",
      loggedForDate: input.loggedForDate ? parseDate(input.loggedForDate) : new Date(),
    },
  });
  return {
    ...row,
    hours: row.hours.toString(),
    loggedForDate: row.loggedForDate.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function createWaterLog(
  workspaceId: string,
  ownerUserId: string,
  input: { amountMl: number; loggedAt?: string },
) {
  const row = await db.waterLog.create({
    data: {
      workspaceId,
      ownerUserId,
      amountMl: input.amountMl,
      source: "user_entered",
      loggedAt: input.loggedAt ? parseDate(input.loggedAt) : new Date(),
    },
  });
  return { ...row, loggedAt: row.loggedAt.toISOString(), createdAt: row.createdAt.toISOString() };
}

export async function createMealEntry(
  workspaceId: string,
  ownerUserId: string,
  input: { mealType: MealType; description: string; notes?: string | null; loggedForDate?: string },
) {
  const row = await db.mealEntry.create({
    data: {
      workspaceId,
      ownerUserId,
      mealType: input.mealType,
      description: input.description,
      notes: input.notes ?? null,
      source: "user_entered",
      loggedForDate: input.loggedForDate ? parseDate(input.loggedForDate) : new Date(),
    },
  });
  return {
    ...row,
    loggedForDate: row.loggedForDate.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function createWellnessGoal(
  workspaceId: string,
  ownerUserId: string,
  input: { metric: WellnessGoalMetric; title: string; targetValue: number; unit: string },
) {
  const row = await db.wellnessGoal.create({
    data: {
      workspaceId,
      ownerUserId,
      metric: input.metric,
      title: input.title,
      targetValue: input.targetValue.toFixed(2),
      unit: input.unit,
      active: true,
    },
  });
  return {
    id: row.id,
    metric: row.metric,
    title: row.title,
    targetValue: row.targetValue.toString(),
    unit: row.unit,
    active: row.active,
  };
}

export async function createWellnessAppointment(
  workspaceId: string,
  ownerUserId: string,
  input: {
    title: string;
    providerLabel?: string | null;
    scheduledAt: string;
    timezone: string;
    notes?: string | null;
  },
) {
  const row = await db.wellnessAppointment.create({
    data: {
      workspaceId,
      ownerUserId,
      title: input.title,
      providerLabel: input.providerLabel ?? null,
      scheduledAt: parseDateTime(input.scheduledAt),
      timezone: input.timezone,
      notes: input.notes ?? null,
      source: "user_entered",
    },
  });
  return {
    id: row.id,
    title: row.title,
    providerLabel: row.providerLabel,
    scheduledAt: row.scheduledAt.toISOString(),
    timezone: row.timezone,
    notes: row.notes,
    source: row.source,
  };
}
