import { z } from "zod";

export const autopilotModeSchema = z.enum(["ASK", "PLAN", "PREPARE", "EXECUTE", "MONITOR"]);
export const autopilotPermissionLevelSchema = z.enum([
  "READ",
  "PREPARE",
  "CONFIRMED_EXECUTION",
  "SCOPED_AUTOMATION",
]);
export const autopilotScopeTypeSchema = z.enum(["DIRECTORY", "DOMAIN"]);

export const createScopeGrantSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    scopeType: autopilotScopeTypeSchema,
    scopeValue: z.string().trim().min(1).max(160),
    permissionLevel: autopilotPermissionLevelSchema.default("READ"),
    expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .strict();

export const createAutopilotRunSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    mode: autopilotModeSchema.default("PREPARE"),
    requestText: z.string().trim().min(3).max(1000),
    steps: z
      .array(
        z
          .object({
            toolName: z.enum([
              "file.list",
              "file.create_folder",
              "file.write",
              "file.read",
              "file.move",
              "file.copy",
              "file.find_duplicates",
              "file.delete",
              "browser.fetch_public",
            ]),
            description: z.string().trim().min(1).max(240),
            input: z.record(z.string(), z.unknown()),
          })
          .strict(),
      )
      .min(1)
      .max(6),
  })
  .strict();

export const approveStepSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    stepIndex: z.number().int().min(0).max(20),
    approvalHash: z.string().trim().length(64),
    decision: z.enum(["approve", "reject"]),
  })
  .strict();

export const runControlSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    action: z.enum(["start", "pause", "resume", "cancel"]),
  })
  .strict();
