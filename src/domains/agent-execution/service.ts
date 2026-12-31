import type { AgentRunStatus, ApprovalDecision, Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordAuditEvent } from "@/lib/audit";
import type { AIProviderId } from "@/lib/ai/types";
import type { WorkspaceRoleValue } from "@/domains/workspace/schemas";

const ROLE_RANK: Readonly<Record<WorkspaceRoleValue, number>> = {
  VIEWER: 0,
  MEMBER: 1,
  ADMIN: 2,
  OWNER: 3,
};

function hasMinimumRole(actual: WorkspaceRoleValue, required: WorkspaceRoleValue): boolean {
  return ROLE_RANK[actual] >= ROLE_RANK[required];
}
import { computeActionHash, verifyActionHash, type AgentPlan } from "./schemas";
import { assertValidRunTransition, isTerminalRunStatus } from "./state-machine";
import {
  APPROVAL_TTL_MS,
  MAX_AGENT_DURATION_MS,
  MAX_AGENT_STEPS,
  redactAgentPayload,
  withToolTimeout,
} from "./prompt-guard";
import { enforceApprovalPolicy, getToolDefinition, highestRiskLevel } from "./tools";
import { createStructuredAgentPlan } from "./planner";

const runInclude = {
  steps: {
    orderBy: { sequence: "asc" as const },
    include: { approval: true },
  },
  approvals: {
    orderBy: { createdAt: "asc" as const },
  },
} satisfies Prisma.AgentRunInclude;

type LoadedRun = Prisma.AgentRunGetPayload<{ include: typeof runInclude }>;

function serializeRun(run: LoadedRun) {
  return {
    id: run.id,
    workspaceId: run.workspaceId,
    conversationId: run.conversationId,
    requestText: run.requestText,
    status: run.status,
    riskLevel: run.riskLevel,
    plan: run.plan as unknown as AgentPlan,
    maxSteps: run.maxSteps,
    maxDurationMs: run.maxDurationMs,
    stepsExecuted: run.stepsExecuted,
    errorCode: run.errorCode,
    errorMessage: run.errorMessage,
    startedAt: run.startedAt.toISOString(),
    completedAt: run.completedAt ? run.completedAt.toISOString() : null,
    createdAt: run.createdAt.toISOString(),
    updatedAt: run.updatedAt.toISOString(),
    steps: run.steps.map((s) => ({
      id: s.id,
      sequence: s.sequence,
      toolName: s.toolName,
      title: s.title,
      riskLevel: s.riskLevel,
      status: s.status,
      approvalRequired: s.approvalRequired,
      actionHash: s.actionHash,
      inputSummary: s.inputSummary,
      outputSummary: s.outputSummary,
      verificationStatus: s.verificationStatus,
      verificationNote: s.verificationNote,
      errorCode: s.errorCode,
      errorMessage: s.errorMessage,
      startedAt: s.startedAt ? s.startedAt.toISOString() : null,
      completedAt: s.completedAt ? s.completedAt.toISOString() : null,
      approval: s.approval
        ? {
            id: s.approval.id,
            decision: s.approval.decision,
            actionHash: s.approval.actionHash,
            summary: s.approval.summary,
            destination: s.approval.destination,
            affectedData: s.approval.affectedData,
            estimatedCost: s.approval.estimatedCost,
            riskLevel: s.approval.riskLevel,
            riskExplanation: s.approval.riskExplanation,
            decidedAt: s.approval.decidedAt ? s.approval.decidedAt.toISOString() : null,
            expiresAt: s.approval.expiresAt.toISOString(),
          }
        : null,
    })),
  };
}

export type SerializedAgentRun = ReturnType<typeof serializeRun>;

async function loadOwnedRun(
  runId: string,
  workspaceId: string,
  userId: string,
): Promise<LoadedRun> {
  const run = await db.agentRun.findFirst({
    where: { id: runId, workspaceId, userId },
    include: runInclude,
  });
  if (!run) {
    throw new AppError("NOT_FOUND", "Agent run not found.", 404);
  }
  return run;
}

async function expireStaleApprovals(runId: string): Promise<number> {
  const now = new Date();
  const res = await db.approval.updateMany({
    where: {
      agentRunId: runId,
      decision: "PENDING",
      expiresAt: { lte: now },
    },
    data: { decision: "EXPIRED", decidedAt: now },
  });
  return res.count;
}

async function transitionRun(
  runId: string,
  from: AgentRunStatus,
  to: AgentRunStatus,
  extra?: Partial<Prisma.AgentRunUpdateInput>,
): Promise<void> {
  assertValidRunTransition(from, to);
  const completedAt = isTerminalRunStatus(to) ? new Date() : undefined;
  await db.agentRun.update({
    where: { id: runId },
    data: {
      status: to,
      ...(completedAt ? { completedAt } : {}),
      ...extra,
    },
  });
}

export async function listAgentRuns(input: {
  workspaceId: string;
  userId: string;
  status?: AgentRunStatus;
}) {
  const now = new Date();
  await db.approval.updateMany({
    where: {
      workspaceId: input.workspaceId,
      requestedByUserId: input.userId,
      decision: "PENDING",
      expiresAt: { lte: now },
    },
    data: { decision: "EXPIRED", decidedAt: now },
  });

  const rows = await db.agentRun.findMany({
    where: {
      workspaceId: input.workspaceId,
      userId: input.userId,
      ...(input.status ? { status: input.status } : {}),
    },
    include: runInclude,
    orderBy: { createdAt: "desc" },
    take: 40,
  });
  return rows.map(serializeRun);
}

export async function getAgentRunById(input: {
  runId: string;
  workspaceId: string;
  userId: string;
}) {
  await expireStaleApprovals(input.runId);
  const run = await loadOwnedRun(input.runId, input.workspaceId, input.userId);
  return serializeRun(run);
}

export async function createAndPlanAgentRun(input: {
  workspaceId: string;
  userId: string;
  role: WorkspaceRoleValue;
  requestText: string;
  conversationId?: string;
  autoExecuteLowRisk?: boolean;
  preferredProvider?: AIProviderId;
  explicitToolAction?: {
    toolName: string;
    title?: string;
    input: Record<string, unknown>;
  };
  requestId?: string;
}) {
  if (input.conversationId) {
    const convo = await db.aIConversation.findFirst({
      where: { id: input.conversationId, workspaceId: input.workspaceId, userId: input.userId },
      select: { id: true },
    });
    if (!convo) {
      throw new AppError("NOT_FOUND", "Referenced conversation not found.", 404);
    }
  }

  const plan = await createStructuredAgentPlan({
    requestText: input.requestText,
    preferredProvider: input.preferredProvider,
    explicitToolAction: input.explicitToolAction,
  });

  // Independent role verification for every planned tool
  for (const step of plan.steps) {
    const tool = getToolDefinition(step.toolName);
    if (!tool) {
      throw new AppError("VALIDATION_ERROR", `Unknown tool: ${step.toolName}`, 400);
    }
    if (!hasMinimumRole(input.role, tool.minimumRole)) {
      throw new AppError(
        "FORBIDDEN",
        `Your workspace role (${input.role}) does not permit tool "${tool.name}" (requires ${tool.minimumRole}).`,
        403,
      );
    }
  }

  const runRisk = highestRiskLevel(plan.steps.map((s) => s.riskLevel));
  const hasApprovalStep = plan.steps.some((s) => s.approvalRequired);
  const expiresAt = new Date(Date.now() + APPROVAL_TTL_MS);

  const createdRunId = await db.$transaction(async (tx) => {
    const run = await tx.agentRun.create({
      data: {
        userId: input.userId,
        workspaceId: input.workspaceId,
        conversationId: input.conversationId ?? null,
        requestText: input.requestText,
        status: "PLANNING",
        riskLevel: runRisk,
        plan: plan as unknown as Prisma.InputJsonValue,
        maxSteps: Math.min(plan.steps.length, MAX_AGENT_STEPS),
        maxDurationMs: MAX_AGENT_DURATION_MS,
      },
    });

    for (const planStep of plan.steps) {
      const tool = getToolDefinition(planStep.toolName)!;
      const approvalRequired = enforceApprovalPolicy(tool.riskLevel, tool.requiresApproval);
      const actionHash = computeActionHash({
        toolName: tool.name,
        workspaceId: input.workspaceId,
        userId: input.userId,
        params: planStep.input,
      });

      const stepRow = await tx.agentStep.create({
        data: {
          agentRunId: run.id,
          sequence: planStep.sequence,
          toolName: tool.name,
          title: planStep.title,
          riskLevel: tool.riskLevel,
          status: approvalRequired ? "AWAITING_APPROVAL" : "PENDING",
          approvalRequired,
          idempotencyKey: `${run.id}:${planStep.sequence}:${randomUUID().slice(0, 8)}`,
          actionHash,
          inputPayload: planStep.input as Prisma.InputJsonValue,
          inputSummary: redactAgentPayload(planStep.input) as Prisma.InputJsonValue,
        },
      });

      if (approvalRequired) {
        const details = tool.describeApproval
          ? tool.describeApproval(planStep.input, input.workspaceId)
          : {
              summary: planStep.title,
              destination: `Workspace ${input.workspaceId}`,
              affectedData: tool.description,
              estimatedCost: null,
              riskExplanation: `${tool.riskLevel}-risk action requires explicit approval.`,
            };

        await tx.approval.create({
          data: {
            agentRunId: run.id,
            stepId: stepRow.id,
            requestedByUserId: input.userId,
            workspaceId: input.workspaceId,
            decision: "PENDING",
            actionHash,
            summary: details.summary,
            destination: details.destination,
            affectedData: details.affectedData,
            estimatedCost: details.estimatedCost ?? null,
            riskLevel: tool.riskLevel,
            riskExplanation: details.riskExplanation,
            expiresAt,
          },
        });
      }
    }

    return run.id;
  });

  await recordAuditEvent({
    workspaceId: input.workspaceId,
    actorUserId: input.userId,
    action: "agent.run.created",
    entityType: "agent_run",
    entityId: createdRunId,
    result: "SUCCESS",
    requestId: input.requestId,
    metadata: {
      riskLevel: runRisk,
      stepCount: plan.steps.length,
      approvalRequired: hasApprovalStep,
      plannerMode: plan.plannerMode,
    },
  });

  const firstStep = plan.steps[0];
  if (hasApprovalStep && firstStep?.approvalRequired) {
    await transitionRun(createdRunId, "PLANNING", "AWAITING_APPROVAL");
  } else if (input.autoExecuteLowRisk) {
    await transitionRun(createdRunId, "PLANNING", "RUNNING");
    return executeAgentRun({
      runId: createdRunId,
      workspaceId: input.workspaceId,
      userId: input.userId,
      role: input.role,
      requestId: input.requestId,
    });
  } else {
    await transitionRun(createdRunId, "PLANNING", "PAUSED");
  }

  return getAgentRunById({
    runId: createdRunId,
    workspaceId: input.workspaceId,
    userId: input.userId,
  });
}

export async function executeAgentRun(input: {
  runId: string;
  workspaceId: string;
  userId: string;
  role: WorkspaceRoleValue;
  requestId?: string;
}): Promise<SerializedAgentRun> {
  await expireStaleApprovals(input.runId);
  let run = await loadOwnedRun(input.runId, input.workspaceId, input.userId);

  if (run.status === "PAUSED") {
    await transitionRun(run.id, "PAUSED", "RUNNING");
    run = await loadOwnedRun(run.id, input.workspaceId, input.userId);
  }
  if (run.status !== "RUNNING") {
    if (run.status === "AWAITING_APPROVAL") {
      return serializeRun(run);
    }
    throw new AppError("CONFLICT", `Cannot execute run in status ${run.status}.`, 409);
  }

  let stepsExecuted = run.stepsExecuted;
  const deadlineMs = run.startedAt.getTime() + run.maxDurationMs;

  for (const step of run.steps) {
    if (step.status === "SUCCEEDED" || step.status === "SKIPPED") continue;
    if (step.status === "CANCELLED") {
      await transitionRun(run.id, "RUNNING", "CANCELLED");
      return getAgentRunById(input);
    }

    // Re-check cancellation, step cap, and wall-clock budget before each step
    const latestStatus = await db.agentRun.findUnique({
      where: { id: run.id },
      select: { status: true },
    });
    if (!latestStatus || latestStatus.status !== "RUNNING") {
      return getAgentRunById(input);
    }

    if (stepsExecuted >= run.maxSteps) {
      await transitionRun(run.id, "RUNNING", "FAILED", {
        errorCode: "STEP_LIMIT_EXCEEDED",
        errorMessage: `Stopped at maximum step cap (${run.maxSteps}).`,
      });
      return getAgentRunById(input);
    }

    if (Date.now() > deadlineMs) {
      await transitionRun(run.id, "RUNNING", "FAILED", {
        errorCode: "RUN_TIMEOUT",
        errorMessage: `Stopped after reaching wall-clock limit (${run.maxDurationMs}ms).`,
      });
      return getAgentRunById(input);
    }

    const tool = getToolDefinition(step.toolName);
    if (!tool) {
      await db.agentStep.update({
        where: { id: step.id },
        data: {
          status: "FAILED",
          errorCode: "UNKNOWN_TOOL",
          errorMessage: `Tool "${step.toolName}" is no longer registered.`,
          completedAt: new Date(),
        },
      });
      await transitionRun(run.id, "RUNNING", "FAILED", {
        errorCode: "UNKNOWN_TOOL",
        errorMessage: `Unregistered tool: ${step.toolName}`,
      });
      return getAgentRunById(input);
    }

    if (!hasMinimumRole(input.role, tool.minimumRole)) {
      await db.agentStep.update({
        where: { id: step.id },
        data: {
          status: "FAILED",
          errorCode: "FORBIDDEN",
          errorMessage: `Role ${input.role} lacks permission for ${tool.name}.`,
          completedAt: new Date(),
        },
      });
      await transitionRun(run.id, "RUNNING", "FAILED", {
        errorCode: "FORBIDDEN",
        errorMessage: `Permission denied for ${tool.name}.`,
      });
      return getAgentRunById(input);
    }

    const requiresApproval = enforceApprovalPolicy(tool.riskLevel, tool.requiresApproval);
    if (requiresApproval) {
      const approval = step.approval;
      if (!approval) {
        await db.agentStep.update({
          where: { id: step.id },
          data: {
            status: "FAILED",
            errorCode: "APPROVAL_MISSING",
            errorMessage: "Required approval record is missing.",
            completedAt: new Date(),
          },
        });
        await transitionRun(run.id, "RUNNING", "FAILED", {
          errorCode: "APPROVAL_MISSING",
          errorMessage: "Blocked execution: missing required approval.",
        });
        return getAgentRunById(input);
      }

      if (approval.decision === "PENDING") {
        if (approval.expiresAt.getTime() <= Date.now()) {
          await db.approval.update({
            where: { id: approval.id },
            data: { decision: "EXPIRED", decidedAt: new Date() },
          });
          await db.agentStep.update({
            where: { id: step.id },
            data: {
              status: "FAILED",
              errorCode: "APPROVAL_EXPIRED",
              errorMessage: "Approval expired before execution.",
              completedAt: new Date(),
            },
          });
          await transitionRun(run.id, "RUNNING", "FAILED", {
            errorCode: "APPROVAL_EXPIRED",
            errorMessage: "Approval expired. Create a new plan to retry.",
          });
          return getAgentRunById(input);
        }
        await transitionRun(run.id, "RUNNING", "AWAITING_APPROVAL");
        return getAgentRunById(input);
      }

      if (approval.decision !== "APPROVED") {
        await transitionRun(run.id, "RUNNING", "CANCELLED", {
          errorCode: `APPROVAL_${approval.decision}`,
          errorMessage: `Step blocked because approval decision is ${approval.decision}.`,
        });
        return getAgentRunById(input);
      }

      // Re-verify exact action hash against current DB payload (prevents DB/param tampering!)
      const recomputedHash = computeActionHash({
        toolName: step.toolName,
        workspaceId: run.workspaceId,
        userId: run.userId,
        params: step.inputPayload,
      });
      if (
        !verifyActionHash(step.actionHash, approval.actionHash) ||
        !verifyActionHash(approval.actionHash, recomputedHash)
      ) {
        await db.agentStep.update({
          where: { id: step.id },
          data: {
            status: "FAILED",
            errorCode: "APPROVAL_HASH_MISMATCH",
            errorMessage: "Blocked execution: action parameters no longer match approved hash.",
            completedAt: new Date(),
          },
        });
        await transitionRun(run.id, "RUNNING", "FAILED", {
          errorCode: "APPROVAL_HASH_MISMATCH",
          errorMessage: "Execution halted due to approval hash mismatch.",
        });
        await recordAuditEvent({
          workspaceId: run.workspaceId,
          actorUserId: input.userId,
          action: "agent.approval.tamper_blocked",
          entityType: "agent_step",
          entityId: step.id,
          result: "FAILURE",
          requestId: input.requestId,
        });
        return getAgentRunById(input);
      }
    }

    // Re-validate strict Zod input schema right before execution
    const parsedInput = tool.inputSchema.safeParse(step.inputPayload);
    if (!parsedInput.success) {
      await db.agentStep.update({
        where: { id: step.id },
        data: {
          status: "FAILED",
          errorCode: "VALIDATION_ERROR",
          errorMessage: "Stored step payload failed strict Zod schema validation.",
          completedAt: new Date(),
        },
      });
      await transitionRun(run.id, "RUNNING", "FAILED", {
        errorCode: "VALIDATION_ERROR",
        errorMessage: `Invalid payload for ${tool.name}.`,
      });
      return getAgentRunById(input);
    }

    await db.agentStep.update({
      where: { id: step.id },
      data: { status: "RUNNING", startedAt: new Date(), errorCode: null, errorMessage: null },
    });

    try {
      const rawOutput = await withToolTimeout(
        tool.execute(
          {
            userId: input.userId,
            workspaceId: input.workspaceId,
            role: input.role,
            idempotencyKey: step.idempotencyKey,
            requestId: input.requestId,
          },
          parsedInput.data as Record<string, unknown>,
        ),
        tool.timeoutMs,
      );

      const parsedOutput = tool.outputSchema.safeParse(rawOutput);
      if (!parsedOutput.success) {
        throw new AppError(
          "INTERNAL_ERROR",
          `Tool "${tool.name}" returned an unexpected output shape.`,
          500,
        );
      }

      const verification = await withToolTimeout(
        tool.verify(
          {
            userId: input.userId,
            workspaceId: input.workspaceId,
            role: input.role,
            idempotencyKey: step.idempotencyKey,
            requestId: input.requestId,
          },
          parsedInput.data as Record<string, unknown>,
          parsedOutput.data,
        ),
        tool.timeoutMs,
      );

      stepsExecuted += 1;
      const verifiedOk = verification.status !== "FAILED";

      await db.agentStep.update({
        where: { id: step.id },
        data: {
          status: verifiedOk ? "SUCCEEDED" : "FAILED",
          outputSummary: redactAgentPayload(parsedOutput.data) as Prisma.InputJsonValue,
          verificationStatus: verification.status,
          verificationNote: verification.note,
          ...(verifiedOk
            ? {}
            : { errorCode: "VERIFICATION_FAILED", errorMessage: verification.note }),
          completedAt: new Date(),
        },
      });
      await db.agentRun.update({
        where: { id: run.id },
        data: { stepsExecuted },
      });

      await recordAuditEvent({
        workspaceId: run.workspaceId,
        actorUserId: input.userId,
        action: `agent.tool.${verifiedOk ? "succeeded" : "verification_failed"}`,
        entityType: "agent_step",
        entityId: step.id,
        result: verifiedOk ? "SUCCESS" : "FAILURE",
        requestId: input.requestId,
        metadata: {
          toolName: tool.name,
          riskLevel: tool.riskLevel,
          verification: verification.status,
        },
      });

      if (!verifiedOk) {
        await transitionRun(run.id, "RUNNING", "FAILED", {
          errorCode: "VERIFICATION_FAILED",
          errorMessage: verification.note,
        });
        return getAgentRunById(input);
      }
    } catch (err) {
      const isTimeout = err instanceof Error && err.message === "TOOL_TIMEOUT";
      const code = isTimeout
        ? "TOOL_TIMEOUT"
        : err instanceof AppError
          ? err.code
          : "INTERNAL_ERROR";
      const message = isTimeout
        ? `Tool "${tool.name}" timed out after ${tool.timeoutMs}ms.`
        : err instanceof AppError
          ? err.message
          : `Tool "${tool.name}" failed safely.`;

      stepsExecuted += 1;
      await db.agentStep.update({
        where: { id: step.id },
        data: {
          status: "FAILED",
          verificationStatus: "FAILED",
          verificationNote: "Execution did not complete.",
          errorCode: code,
          errorMessage: message,
          completedAt: new Date(),
        },
      });
      await db.agentRun.update({
        where: { id: run.id },
        data: { stepsExecuted },
      });
      await transitionRun(run.id, "RUNNING", "FAILED", {
        errorCode: code,
        errorMessage: message,
      });
      return getAgentRunById(input);
    }
  }

  await transitionRun(run.id, "RUNNING", "SUCCEEDED", {
    errorCode: null,
    errorMessage: null,
  });
  return getAgentRunById(input);
}

export async function approveAgentStep(input: {
  runId: string;
  approvalId: string;
  actionHash: string;
  workspaceId: string;
  userId: string;
  role: WorkspaceRoleValue;
  requestId?: string;
}) {
  await expireStaleApprovals(input.runId);
  const run = await loadOwnedRun(input.runId, input.workspaceId, input.userId);
  if (isTerminalRunStatus(run.status)) {
    throw new AppError("CONFLICT", `Run is already ${run.status}.`, 409);
  }

  const approval = await db.approval.findFirst({
    where: {
      id: input.approvalId,
      agentRunId: run.id,
      workspaceId: input.workspaceId,
      requestedByUserId: input.userId,
    },
    include: { step: true },
  });
  if (!approval) {
    throw new AppError("NOT_FOUND", "Approval not found.", 404);
  }
  if (approval.decision !== "PENDING") {
    throw new AppError(
      "CONFLICT",
      `Approval is no longer pending (current decision: ${approval.decision}).`,
      409,
    );
  }
  if (approval.expiresAt.getTime() <= Date.now()) {
    await db.approval.update({
      where: { id: approval.id },
      data: { decision: "EXPIRED", decidedAt: new Date() },
    });
    throw new AppError("CONFLICT", "Approval has expired. Create a new plan.", 409);
  }

  // Re-compute exact payload hash and verify constant-time match across client, approval, and step
  const recomputedHash = computeActionHash({
    toolName: approval.step.toolName,
    workspaceId: run.workspaceId,
    userId: run.userId,
    params: approval.step.inputPayload,
  });

  if (
    !verifyActionHash(approval.actionHash, input.actionHash) ||
    !verifyActionHash(approval.step.actionHash, recomputedHash) ||
    !verifyActionHash(approval.actionHash, recomputedHash)
  ) {
    await recordAuditEvent({
      workspaceId: input.workspaceId,
      actorUserId: input.userId,
      action: "agent.approval.hash_mismatch",
      entityType: "approval",
      entityId: approval.id,
      result: "FAILURE",
      requestId: input.requestId,
    });
    throw new AppError(
      "CONFLICT",
      "Approval hash mismatch: proposed action parameters have changed or do not match.",
      409,
    );
  }

  // Atomic single-use transition prevents replay/double-approval
  const claimed = await db.approval.updateMany({
    where: {
      id: approval.id,
      decision: "PENDING" as ApprovalDecision,
      expiresAt: { gt: new Date() },
    },
    data: { decision: "APPROVED", decidedAt: new Date() },
  });
  if (claimed.count !== 1) {
    throw new AppError("CONFLICT", "Approval was already processed or expired.", 409);
  }

  await db.agentStep.update({
    where: { id: approval.stepId },
    data: { status: "PENDING" },
  });

  if (run.status !== "RUNNING") {
    await transitionRun(run.id, run.status, "RUNNING");
  }

  await recordAuditEvent({
    workspaceId: input.workspaceId,
    actorUserId: input.userId,
    action: "agent.approval.approved",
    entityType: "approval",
    entityId: approval.id,
    result: "SUCCESS",
    requestId: input.requestId,
    metadata: { toolName: approval.step.toolName, riskLevel: approval.riskLevel },
  });

  return executeAgentRun({
    runId: run.id,
    workspaceId: input.workspaceId,
    userId: input.userId,
    role: input.role,
    requestId: input.requestId,
  });
}

export async function rejectAgentStep(input: {
  runId: string;
  approvalId: string;
  reason?: string;
  workspaceId: string;
  userId: string;
  requestId?: string;
}) {
  const run = await loadOwnedRun(input.runId, input.workspaceId, input.userId);
  if (isTerminalRunStatus(run.status)) {
    throw new AppError("CONFLICT", `Run is already ${run.status}.`, 409);
  }

  const approval = await db.approval.findFirst({
    where: {
      id: input.approvalId,
      agentRunId: run.id,
      workspaceId: input.workspaceId,
      requestedByUserId: input.userId,
    },
  });
  if (!approval) {
    throw new AppError("NOT_FOUND", "Approval not found.", 404);
  }
  if (approval.decision !== "PENDING") {
    throw new AppError("CONFLICT", `Approval is already ${approval.decision}.`, 409);
  }

  await db.$transaction([
    db.approval.update({
      where: { id: approval.id },
      data: { decision: "REJECTED", decidedAt: new Date() },
    }),
    db.agentStep.update({
      where: { id: approval.stepId },
      data: {
        status: "CANCELLED",
        errorCode: "APPROVAL_REJECTED",
        errorMessage: input.reason?.trim() || "Rejected by user.",
        completedAt: new Date(),
      },
    }),
    db.agentStep.updateMany({
      where: { agentRunId: run.id, status: { in: ["PENDING", "AWAITING_APPROVAL"] } },
      data: { status: "CANCELLED", completedAt: new Date() },
    }),
  ]);

  await transitionRun(run.id, run.status, "CANCELLED", {
    errorCode: "APPROVAL_REJECTED",
    errorMessage: input.reason?.trim() || "Action rejected by user.",
  });

  await recordAuditEvent({
    workspaceId: input.workspaceId,
    actorUserId: input.userId,
    action: "agent.approval.rejected",
    entityType: "approval",
    entityId: approval.id,
    result: "SUCCESS",
    requestId: input.requestId,
  });

  return getAgentRunById({
    runId: run.id,
    workspaceId: input.workspaceId,
    userId: input.userId,
  });
}

export async function pauseAgentRun(input: {
  runId: string;
  workspaceId: string;
  userId: string;
  requestId?: string;
}) {
  const run = await loadOwnedRun(input.runId, input.workspaceId, input.userId);
  await transitionRun(run.id, run.status, "PAUSED");
  await recordAuditEvent({
    workspaceId: input.workspaceId,
    actorUserId: input.userId,
    action: "agent.run.paused",
    entityType: "agent_run",
    entityId: run.id,
    result: "SUCCESS",
    requestId: input.requestId,
  });
  return getAgentRunById(input);
}

export async function resumeAgentRun(input: {
  runId: string;
  workspaceId: string;
  userId: string;
  role: WorkspaceRoleValue;
  requestId?: string;
}) {
  const run = await loadOwnedRun(input.runId, input.workspaceId, input.userId);
  if (run.status !== "PAUSED") {
    throw new AppError(
      "CONFLICT",
      run.status === "AWAITING_APPROVAL"
        ? "Approve or reject the pending approval step to continue."
        : `Cannot resume run in status ${run.status}.`,
      409,
    );
  }
  await transitionRun(run.id, "PAUSED", "RUNNING");
  return executeAgentRun(input);
}

export async function cancelAgentRun(input: {
  runId: string;
  workspaceId: string;
  userId: string;
  requestId?: string;
}) {
  const run = await loadOwnedRun(input.runId, input.workspaceId, input.userId);
  if (isTerminalRunStatus(run.status)) {
    throw new AppError("CONFLICT", `Run is already ${run.status}.`, 409);
  }

  const now = new Date();
  await db.$transaction([
    db.approval.updateMany({
      where: { agentRunId: run.id, decision: "PENDING" },
      data: { decision: "EXPIRED", decidedAt: now },
    }),
    db.agentStep.updateMany({
      where: { agentRunId: run.id, status: { in: ["PENDING", "AWAITING_APPROVAL", "RUNNING"] } },
      data: {
        status: "CANCELLED",
        errorCode: "RUN_CANCELLED",
        errorMessage: "Cancelled by user.",
        completedAt: now,
      },
    }),
  ]);
  await transitionRun(run.id, run.status, "CANCELLED", {
    errorCode: "RUN_CANCELLED",
    errorMessage: "Cancelled by user.",
  });

  await recordAuditEvent({
    workspaceId: input.workspaceId,
    actorUserId: input.userId,
    action: "agent.run.cancelled",
    entityType: "agent_run",
    entityId: run.id,
    result: "SUCCESS",
    requestId: input.requestId,
  });

  return getAgentRunById(input);
}
