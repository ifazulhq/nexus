import { z } from "zod";

export const AVAILABLE_MODULES = [
  "dashboard",
  "intelligence",
  "schedule",
  "goals_tasks",
  "finance",
  "knowledge",
  "actions",
  "shopping",
  "travel",
  "home",
  "life_admin",
  "learning",
  "wellness",
] as const;

export const INITIAL_WIDGET_IDS = [
  "daily_briefing",
  "agenda",
  "priority_tasks",
  "overdue_tasks",
  "goal_progress",
  "habit_tracker",
  "recent_notes",
  "notifications",
  "recent_activity",
  "quick_actions",
] as const;

export const DATE_FORMATS = ["yyyy-MM-dd", "dd/MM/yyyy", "MM/dd/yyyy", "d MMM yyyy"] as const;

export function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const timezoneSchema = z
  .string()
  .min(1, "Timezone is required.")
  .max(80)
  .refine(isValidIanaTimezone, "Please select a valid IANA timezone.");

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1, "Display name is required.").max(80).optional(),
  locale: z
    .string()
    .trim()
    .regex(/^[a-z]{2}(-[A-Z]{2})?$/, "Use a valid locale code such as en-US.")
    .optional(),
  timezone: timezoneSchema.optional(),
  dateFormat: z.enum(DATE_FORMATS).optional(),
  timeFormat: z.enum(["HOUR_12", "HOUR_24"]).optional(),
  weekStart: z.enum(["MONDAY", "SUNDAY", "SATURDAY"]).optional(),
});

export const completeOnboardingSchema = z.object({
  displayName: z.string().trim().min(1, "Display name is required.").max(80),
  locale: z
    .string()
    .trim()
    .regex(/^[a-z]{2}(-[A-Z]{2})?$/, "Use a valid locale code such as en-US.")
    .default("en-US"),
  timezone: timezoneSchema.default("UTC"),
  dateFormat: z.enum(DATE_FORMATS).default("yyyy-MM-dd"),
  timeFormat: z.enum(["HOUR_12", "HOUR_24"]).default("HOUR_24"),
  weekStart: z.enum(["MONDAY", "SUNDAY", "SATURDAY"]).default("MONDAY"),
  selectedModules: z.array(z.enum(AVAILABLE_MODULES)).max(AVAILABLE_MODULES.length).default([]),
  initialWidgets: z.array(z.enum(INITIAL_WIDGET_IDS)).max(INITIAL_WIDGET_IDS.length).default([]),
  aiMemoryAcknowledged: z.boolean().default(true),
});

export const updatePreferenceSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9._-]+$/i, "Preference key contains invalid characters."),
  value: z.union([z.string().max(2000), z.number().finite(), z.boolean(), z.null()]),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type CompleteOnboardingInput = z.infer<typeof completeOnboardingSchema>;
