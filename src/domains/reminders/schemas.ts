import { z } from "zod";
import { isValidIanaTimezone } from "@/domains/identity/schemas";
import { parseRecurrenceRule } from "@/lib/time/recurrence";

const isoDateTime = z.string().datetime({ offset: true }).or(z.string().datetime());

const optionalRecurrence = z
  .string()
  .trim()
  .max(120)
  .refine((val) => val === "" || parseRecurrenceRule(val) !== null, {
    message: "Invalid recurrence rule.",
  })
  .nullable()
  .optional();

export const reminderStatusSchema = z.enum(["PENDING", "SENT", "SNOOZED", "DISMISSED"]);

export const createReminderSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  eventId: z.string().trim().min(1).nullable().optional(),
  title: z.string().trim().min(1, "Reminder title is required.").max(180),
  body: z.string().trim().max(1000).nullable().optional(),
  dueAt: isoDateTime,
  timezone: z.string().trim().refine(isValidIanaTimezone, "Invalid timezone.").default("UTC"),
  recurrenceRule: optionalRecurrence,
  relatedEntityType: z.string().trim().max(40).nullable().optional(),
  relatedEntityId: z.string().trim().max(80).nullable().optional(),
  channels: z
    .array(z.enum(["in_app", "email", "push"]))
    .min(1)
    .default(["in_app"]),
  idempotencyKey: z.string().trim().min(1).max(160).optional(),
});

export const updateReminderSchema = z.object({
  title: z.string().trim().min(1).max(180).optional(),
  body: z.string().trim().max(1000).nullable().optional(),
  dueAt: isoDateTime.optional(),
  timezone: z.string().trim().refine(isValidIanaTimezone, "Invalid timezone.").optional(),
  recurrenceRule: optionalRecurrence,
});

export const snoozeReminderSchema = z.object({
  minutes: z.number().int().min(1).max(10_080).optional(),
  snoozeUntil: isoDateTime.optional(),
});

export type CreateReminderInput = z.infer<typeof createReminderSchema>;
export type UpdateReminderInput = z.infer<typeof updateReminderSchema>;
export type SnoozeReminderInput = z.infer<typeof snoozeReminderSchema>;
