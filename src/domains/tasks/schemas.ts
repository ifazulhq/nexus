import { z } from "zod";
import { isValidIanaTimezone } from "@/domains/identity/schemas";
import { parseRecurrenceRule } from "@/lib/time/recurrence";

export const taskStatusSchema = z.enum([
  "INBOX",
  "TODO",
  "IN_PROGRESS",
  "BLOCKED",
  "DONE",
  "CANCELLED",
]);

export const taskPrioritySchema = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);

export const taskViewSchema = z.enum([
  "inbox",
  "today",
  "upcoming",
  "overdue",
  "completed",
  "by_goal",
  "archived",
  "all",
]);

const optionalIsoDateTime = z
  .string()
  .datetime({ offset: true })
  .or(z.string().datetime())
  .nullable()
  .optional();

const optionalRecurrenceRule = z
  .string()
  .trim()
  .max(120)
  .refine((val) => val === "" || parseRecurrenceRule(val) !== null, {
    message: "Invalid recurrence rule (use DAILY, WEEKLY, MONTHLY, YEARLY, or FREQ=... syntax).",
  })
  .nullable()
  .optional();

export const createTaskSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  title: z.string().trim().min(1, "Task title is required.").max(200),
  description: z.string().trim().max(4000).nullable().optional(),
  status: taskStatusSchema.default("TODO"),
  priority: taskPrioritySchema.default("MEDIUM"),
  dueAt: optionalIsoDateTime,
  startAt: optionalIsoDateTime,
  timezone: z.string().trim().refine(isValidIanaTimezone, "Invalid timezone.").default("UTC"),
  recurrenceRule: optionalRecurrenceRule,
  parentTaskId: z.string().trim().min(1).nullable().optional(),
  goalId: z.string().trim().min(1).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(15).optional(),
});

export const updateTaskSchema = z.object({
  title: z.string().trim().min(1, "Task title is required.").max(200).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  status: taskStatusSchema.optional(),
  priority: taskPrioritySchema.optional(),
  dueAt: optionalIsoDateTime,
  startAt: optionalIsoDateTime,
  timezone: z.string().trim().refine(isValidIanaTimezone, "Invalid timezone.").optional(),
  recurrenceRule: optionalRecurrenceRule,
  parentTaskId: z.string().trim().min(1).nullable().optional(),
  goalId: z.string().trim().min(1).nullable().optional(),
  sortOrder: z.number().int().min(0).max(1_000_000).optional(),
  archived: z.boolean().optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(15).optional(),
});

export const bulkTaskSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  taskIds: z.array(z.string().trim().min(1)).min(1).max(100),
  action: z.enum(["set_status", "set_priority", "set_due_date", "archive", "restore", "delete"]),
  status: taskStatusSchema.optional(),
  priority: taskPrioritySchema.optional(),
  dueAt: optionalIsoDateTime,
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type BulkTaskInput = z.infer<typeof bulkTaskSchema>;
export type TaskView = z.infer<typeof taskViewSchema>;
