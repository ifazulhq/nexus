import { z } from "zod";

export const notificationCategorySchema = z.enum([
  "TASKS",
  "SCHEDULE",
  "GOALS",
  "FINANCE",
  "DOCUMENTS",
  "WORKFLOWS",
  "INTEGRATIONS",
  "AGENT_RUNS",
  "SECURITY",
  "SHARED_WORKSPACE",
]);

export const updateNotificationSchema = z.object({
  action: z.enum(["mark_read", "mark_unread", "dismiss"]),
});

const hhmmSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm 24-hour format.");

export const updateNotificationPreferenceSchema = z.object({
  category: notificationCategorySchema,
  inAppEnabled: z.boolean(),
  emailEnabled: z.boolean().default(false),
  pushEnabled: z.boolean().default(false),
  quietHoursEnabled: z.boolean().default(false),
  quietHoursStart: hhmmSchema.default("22:00"),
  quietHoursEnd: hhmmSchema.default("07:00"),
});

export const ALL_NOTIFICATION_CATEGORIES = notificationCategorySchema.options;
