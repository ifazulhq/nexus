import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const agentRunStatusSchema = z.enum([
  "PLANNING",
  "AWAITING_APPROVAL",
  "RUNNING",
  "PAUSED",
  "SUCCEEDED",
  "FAILED",
  "CANCELLED",
]);

export const agentRiskLevelSchema = z.enum(["LOW", "MODERATE", "HIGH", "CRITICAL_EXTERNAL"]);

export const agentStepStatusSchema = z.enum([
  "PENDING",
  "AWAITING_APPROVAL",
  "RUNNING",
  "SUCCEEDED",
  "FAILED",
  "SKIPPED",
  "CANCELLED",
]);

export const approvalDecisionSchema = z.enum(["PENDING", "APPROVED", "REJECTED", "EXPIRED"]);

export const planStepSchema = z.object({
  sequence: z.number().int().min(1).max(6),
  toolName: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(160),
  rationale: z.string().trim().min(1).max(400),
  input: z.record(z.string(), z.unknown()),
  riskLevel: agentRiskLevelSchema,
  approvalRequired: z.boolean(),
  verificationMethod: z.string().trim().min(1).max(300),
});

export const agentPlanSchema = z.object({
  goal: z.string().trim().min(1).max(400),
  assumptions: z.array(z.string().trim().min(1).max(240)).max(8),
  requiredTools: z.array(z.string().trim().min(1).max(80)).max(6),
  dataSources: z.array(z.string().trim().min(1).max(120)).max(8),
  dependencies: z.array(z.string().trim().min(1).max(200)).max(8),
  risks: z.array(z.string().trim().min(1).max(300)).max(8),
  approvalPoints: z.array(z.string().trim().min(1).max(240)).max(6),
  expectedOutcome: z.string().trim().min(1).max(400),
  verificationMethod: z.string().trim().min(1).max(400),
  plannerMode: z.enum(["deterministic", "gemini", "openai"]),
  steps: z.array(planStepSchema).min(1).max(6),
});

export type AgentPlan = z.infer<typeof agentPlanSchema>;
export type PlanStep = z.infer<typeof planStepSchema>;

export const createAgentRunSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    conversationId: z.string().trim().min(1).optional(),
    requestText: z.string().trim().min(3, "Describe what you want NEXUS to plan.").max(2000),
    autoExecuteLowRisk: z.boolean().default(false),
    preferredProvider: z.enum(["gemini", "openai"]).optional(),
    explicitToolAction: z
      .object({
        toolName: z.string().trim().min(1).max(80),
        title: z.string().trim().min(1).max(160).optional(),
        input: z.record(z.string(), z.unknown()),
      })
      .strict()
      .optional(),
  })
  .strict();

export const approveAgentStepSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    approvalId: z.string().trim().min(1),
    actionHash: z
      .string()
      .trim()
      .regex(/^[a-f0-9]{64}$/, "Invalid action hash format."),
    confirm: z.literal(true),
  })
  .strict();

export const rejectAgentStepSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    approvalId: z.string().trim().min(1),
    reason: z.string().trim().max(300).optional(),
  })
  .strict();

export const runActionSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
  })
  .strict();

/**
 * Produces deterministic canonical JSON with sorted keys so action hashes are stable
 * across object key insertion orders.
 */
export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`).join(",")}}`;
}

/**
 * Binds an approval strictly to the exact tool, workspace, actor, and validated parameters.
 */
export function computeActionHash(payload: {
  toolName: string;
  workspaceId: string;
  userId: string;
  params: unknown;
}): string {
  const canonical = canonicalizeJson({
    toolName: payload.toolName,
    workspaceId: payload.workspaceId,
    userId: payload.userId,
    params: payload.params,
  });
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

/**
 * Constant-time SHA-256 hex digest comparison.
 */
export function verifyActionHash(expectedHex: string, suppliedHex: string): boolean {
  if (!/^[a-f0-9]{64}$/.test(expectedHex) || !/^[a-f0-9]{64}$/.test(suppliedHex)) {
    return false;
  }
  const a = Buffer.from(expectedHex, "hex");
  const b = Buffer.from(suppliedHex, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
