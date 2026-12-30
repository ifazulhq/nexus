import { z } from "zod";

export const goalStatusSchema = z.enum([
  "NOT_STARTED",
  "ACTIVE",
  "PAUSED",
  "COMPLETED",
  "ARCHIVED",
]);

export const goalProgressModeSchema = z.enum(["MANUAL", "MILESTONES", "TASKS", "NUMERIC"]);

export const milestoneStatusSchema = z.enum(["PENDING", "IN_PROGRESS", "COMPLETED", "SKIPPED"]);

const optionalIsoDate = z
  .string()
  .datetime({ offset: true })
  .or(z.string().datetime())
  .nullable()
  .optional();

export const createGoalSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  title: z.string().trim().min(1, "Goal title is required.").max(180),
  description: z.string().trim().max(4000).nullable().optional(),
  category: z.string().trim().max(60).nullable().optional(),
  status: goalStatusSchema.default("ACTIVE"),
  targetDate: optionalIsoDate,
  progressMode: goalProgressModeSchema.default("MILESTONES"),
  manualProgress: z.number().int().min(0).max(100).default(0),
  targetValue: z.number().finite().positive().max(1_000_000_000).nullable().optional(),
  currentValue: z.number().finite().min(0).max(1_000_000_000).nullable().optional(),
  unit: z.string().trim().max(24).nullable().optional(),
});

export const updateGoalSchema = z.object({
  title: z.string().trim().min(1, "Goal title is required.").max(180).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  category: z.string().trim().max(60).nullable().optional(),
  status: goalStatusSchema.optional(),
  targetDate: optionalIsoDate,
  progressMode: goalProgressModeSchema.optional(),
  manualProgress: z.number().int().min(0).max(100).optional(),
  targetValue: z.number().finite().positive().max(1_000_000_000).nullable().optional(),
  currentValue: z.number().finite().min(0).max(1_000_000_000).nullable().optional(),
  unit: z.string().trim().max(24).nullable().optional(),
});

export const createMilestoneSchema = z.object({
  title: z.string().trim().min(1, "Milestone title is required.").max(180),
  description: z.string().trim().max(2000).nullable().optional(),
  dueAt: optionalIsoDate,
  sortOrder: z.number().int().min(0).max(10_000).optional(),
});

export const updateMilestoneSchema = z.object({
  title: z.string().trim().min(1, "Milestone title is required.").max(180).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  dueAt: optionalIsoDate,
  sortOrder: z.number().int().min(0).max(10_000).optional(),
  status: milestoneStatusSchema.optional(),
});

export type CreateGoalInput = z.infer<typeof createGoalSchema>;
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>;
export type CreateMilestoneInput = z.infer<typeof createMilestoneSchema>;
export type UpdateMilestoneInput = z.infer<typeof updateMilestoneSchema>;
