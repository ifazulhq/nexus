import { z } from "zod";

const localDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD local date format.");

const reminderTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm 24-hour format.")
  .nullable()
  .optional();

export const habitFrequencyTypeSchema = z.enum(["DAILY", "WEEKDAYS", "WEEKLY_COUNT"]);

export const habitFrequencyConfigSchema = z
  .object({
    daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).optional(),
    targetPerWeek: z.number().int().min(1).max(7).optional(),
  })
  .default({});

export const createHabitSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  title: z.string().trim().min(1, "Habit title is required.").max(160),
  description: z.string().trim().max(1500).nullable().optional(),
  frequencyType: habitFrequencyTypeSchema.default("DAILY"),
  frequencyConfig: habitFrequencyConfigSchema,
  startDate: localDateSchema,
  endDate: localDateSchema.nullable().optional(),
  reminderTime: reminderTimeSchema,
});

export const updateHabitSchema = z.object({
  title: z.string().trim().min(1, "Habit title is required.").max(160).optional(),
  description: z.string().trim().max(1500).nullable().optional(),
  frequencyType: habitFrequencyTypeSchema.optional(),
  frequencyConfig: habitFrequencyConfigSchema.optional(),
  startDate: localDateSchema.optional(),
  endDate: localDateSchema.nullable().optional(),
  reminderTime: reminderTimeSchema,
  archived: z.boolean().optional(),
});

export const upsertHabitEntrySchema = z.object({
  localDate: localDateSchema,
  status: z.enum(["COMPLETED", "SKIPPED", "CLEAR"]),
  note: z.string().trim().max(500).nullable().optional(),
});

export type CreateHabitInput = z.infer<typeof createHabitSchema>;
export type UpdateHabitInput = z.infer<typeof updateHabitSchema>;
export type UpsertHabitEntryInput = z.infer<typeof upsertHabitEntrySchema>;
