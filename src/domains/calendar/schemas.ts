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

export const calendarEventStatusSchema = z.enum(["CONFIRMED", "TENTATIVE", "CANCELLED"]);

export const createEventSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    title: z.string().trim().min(1, "Event title is required.").max(200),
    description: z.string().trim().max(4000).nullable().optional(),
    location: z.string().trim().max(300).nullable().optional(),
    category: z.string().trim().max(60).nullable().optional(),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit hex color.")
      .nullable()
      .optional(),
    startAt: isoDateTime,
    endAt: isoDateTime,
    timezone: z.string().trim().refine(isValidIanaTimezone, "Invalid timezone.").default("UTC"),
    isAllDay: z.boolean().default(false),
    recurrenceRule: optionalRecurrence,
    status: calendarEventStatusSchema.default("CONFIRMED"),
    taskId: z.string().trim().min(1).nullable().optional(),
    reminderMinutesBefore: z.number().int().min(0).max(10_080).nullable().optional(),
  })
  .refine((data) => Date.parse(data.endAt) > Date.parse(data.startAt), {
    message: "End time must be after start time.",
    path: ["endAt"],
  });

export const updateEventSchema = z.object({
  title: z.string().trim().min(1, "Event title is required.").max(200).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  location: z.string().trim().max(300).nullable().optional(),
  category: z.string().trim().max(60).nullable().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit hex color.")
    .nullable()
    .optional(),
  startAt: isoDateTime.optional(),
  endAt: isoDateTime.optional(),
  timezone: z.string().trim().refine(isValidIanaTimezone, "Invalid timezone.").optional(),
  isAllDay: z.boolean().optional(),
  recurrenceRule: optionalRecurrence,
  status: calendarEventStatusSchema.optional(),
});

export const scheduleTaskSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    startAt: isoDateTime,
    endAt: isoDateTime,
    timezone: z.string().trim().refine(isValidIanaTimezone, "Invalid timezone.").default("UTC"),
    reminderMinutesBefore: z.number().int().min(0).max(10_080).nullable().optional(),
  })
  .refine((data) => Date.parse(data.endAt) > Date.parse(data.startAt), {
    message: "End time must be after start time.",
    path: ["endAt"],
  });

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type ScheduleTaskInput = z.infer<typeof scheduleTaskSchema>;
