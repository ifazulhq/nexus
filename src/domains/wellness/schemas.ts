import { z } from "zod";
import { isValidIanaTimezone } from "@/domains/identity/schemas";

const isoDate = z
  .string()
  .datetime({ offset: true })
  .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/));

const isoDateTime = z
  .string()
  .datetime({ offset: true })
  .or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/));

export const workoutIntensitySchema = z.enum(["LOW", "MODERATE", "HIGH"]);
export const mealTypeSchema = z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]);
export const wellnessGoalMetricSchema = z.enum([
  "WORKOUT_MINUTES_WEEKLY",
  "SLEEP_HOURS_DAILY",
  "WATER_ML_DAILY",
  "CUSTOM",
]);

export const createWorkoutSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    activityType: z.string().trim().min(1).max(80),
    durationMinutes: z.number().int().min(1).max(1440),
    intensity: workoutIntensitySchema.default("MODERATE"),
    notes: z.string().trim().max(400).nullable().optional(),
    loggedAt: isoDate.optional(),
  })
  .strict();

export const createSleepSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    hours: z.number().min(0.5).max(24),
    quality: z.number().int().min(1).max(5),
    notes: z.string().trim().max(400).nullable().optional(),
    loggedForDate: isoDate.optional(),
  })
  .strict();

export const createWaterSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    amountMl: z.number().int().min(50).max(10000),
    loggedAt: isoDate.optional(),
  })
  .strict();

export const createMealSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    mealType: mealTypeSchema,
    description: z.string().trim().min(1).max(240),
    notes: z.string().trim().max(400).nullable().optional(),
    loggedForDate: isoDate.optional(),
  })
  .strict();

export const createWellnessGoalSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    metric: wellnessGoalMetricSchema,
    title: z.string().trim().min(1).max(120),
    targetValue: z.number().positive().max(100000),
    unit: z.string().trim().min(1).max(24),
  })
  .strict();

export const createWellnessAppointmentSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    title: z.string().trim().min(1).max(140),
    providerLabel: z.string().trim().max(120).nullable().optional(),
    scheduledAt: isoDateTime,
    timezone: z.string().trim().refine(isValidIanaTimezone, "Invalid timezone.").default("UTC"),
    notes: z.string().trim().max(400).nullable().optional(),
  })
  .strict();
