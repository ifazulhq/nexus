import { z } from "zod";
import { isValidIanaTimezone } from "@/domains/identity/schemas";
import { isValidCronExpression } from "./cron";

export const workflowTriggerTypeSchema = z.enum(["MANUAL", "SCHEDULED"]);

export const workflowStepTypeSchema = z.enum([
  "CONDITION",
  "CREATE_TASK",
  "CREATE_NOTE",
  "CREATE_REMINDER",
  "SEND_NOTIFICATION",
  "DISPATCH_REMINDERS",
  "SUMMARIZE_WORKSPACE",
  "APPROVAL_GATE",
]);

export const workflowFailurePolicySchema = z.enum(["STOP", "CONTINUE", "RETRY"]);

export const workflowTriggerInputSchema = z
  .object({
    triggerType: workflowTriggerTypeSchema,
    cronExpression: z.string().trim().max(80).nullable().optional(),
    timezone: z
      .string()
      .trim()
      .refine(isValidIanaTimezone, "Invalid IANA timezone.")
      .default("UTC"),
    config: z.record(z.string(), z.unknown()).default({}),
  })
  .strict()
  .refine(
    (t) =>
      t.triggerType !== "SCHEDULED" ||
      (typeof t.cronExpression === "string" && isValidCronExpression(t.cronExpression)),
    {
      message: "Scheduled triggers require a valid 5-field cron expression (e.g. 0 9 * * *).",
      path: ["cronExpression"],
    },
  );

export const workflowStepInputSchema = z
  .object({
    name: z.string().trim().min(1, "Step name is required.").max(120),
    stepType: workflowStepTypeSchema,
    config: z.record(z.string(), z.unknown()).default({}),
    failurePolicy: workflowFailurePolicySchema.default("STOP"),
    maxRetries: z.number().int().min(0).max(3).default(2),
    requiresApproval: z.boolean().default(false),
  })
  .strict();

export const createWorkflowSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    name: z.string().trim().min(2, "Workflow name is required.").max(120),
    description: z.string().trim().max(600).nullable().optional(),
    enabled: z.boolean().default(true),
    triggers: z.array(workflowTriggerInputSchema).min(1).max(3),
    steps: z.array(workflowStepInputSchema).min(1).max(8),
  })
  .strict();

export const updateWorkflowSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(600).nullable().optional(),
    enabled: z.boolean().optional(),
    triggers: z.array(workflowTriggerInputSchema).min(1).max(3).optional(),
    steps: z.array(workflowStepInputSchema).min(1).max(8).optional(),
  })
  .strict();

export const runWorkflowSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    idempotencyKey: z.string().trim().min(4).max(140).optional(),
    executeInline: z.boolean().default(false),
  })
  .strict();

export const approveWorkflowStepSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    approvalId: z.string().trim().min(1),
    actionHash: z
      .string()
      .trim()
      .regex(/^[a-f0-9]{64}$/),
    confirm: z.literal(true),
  })
  .strict();

export const rejectWorkflowStepSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    approvalId: z.string().trim().min(1),
    reason: z.string().trim().max(300).optional(),
  })
  .strict();

export const workflowConditionConfigSchema = z.object({
  operator: z
    .enum(["always", "has_overdue_tasks", "open_tasks_gt", "day_of_week_in"])
    .default("always"),
  threshold: z.number().int().min(0).max(10_000).optional(),
  days: z.array(z.number().int().min(0).max(6)).optional(),
});

export type CreateWorkflowInput = z.infer<typeof createWorkflowSchema>;
export type UpdateWorkflowInput = z.infer<typeof updateWorkflowSchema>;
export type WorkflowStepInput = z.infer<typeof workflowStepInputSchema>;
export type WorkflowTriggerInput = z.infer<typeof workflowTriggerInputSchema>;
