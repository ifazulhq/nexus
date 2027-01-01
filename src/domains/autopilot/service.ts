import type { AutopilotRiskTier, AutopilotStep, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordAuditEvent } from "@/lib/audit";
import { constantTimeHexEqual, sha256Hex } from "@/lib/crypto/envelope";
import { redactAgentPayload } from "@/domains/agent-execution/prompt-guard";
import { assertAutopilotTransition } from "./state-machine";
import {
  copyScopedFile,
  createScopedFolder,
  deleteScopedFile,
  findScopedDuplicates,
  listScopedFiles,
  moveScopedFile,
  readScopedFile,
  writeScopedFile,
} from "./file-agent";
import { fetchAllowlistedPublicPage } from "./browser-agent";

const RISK_POLICY: Readonly<
  Record<string, { riskTier: AutopilotRiskTier; requiresApproval: boolean }>
> = {
  "file.list": { riskTier: "LOW", requiresApproval: false },
  "file.read": { riskTier: "LOW", requiresApproval: false },
  "file.find_duplicates": { riskTier: "LOW", requiresApproval: false },
  "browser.fetch_public": { riskTier: "LOW", requiresApproval: false },
  "file.create_folder": { riskTier: "MODERATE", requiresApproval: false },
  "file.write": { riskTier: "MODERATE", requiresApproval: false },
  "file.copy": { riskTier: "MODERATE", requiresApproval: false },
  "file.move": { riskTier: "HIGH", requiresApproval: true },
  "file.delete": { riskTier: "CRITICAL", requiresApproval: true },
};

export function computeAutopilotApprovalHash(input: {
  runId: string;
  stepIndex: number;
  toolName: string;
  inputJson: Record<string, unknown>;
}): string {
  const canonical = JSON.stringify({
    inputJson: input.inputJson,
    runId: input.runId,
    stepIndex: input.stepIndex,
    toolName: input.toolName,
  });
  return sha256Hex(canonical);
}

function serializeStep(s: AutopilotStep) {
  return {
    id: s.id,
    stepIndex: s.stepIndex,
    toolName: s.toolName,
    description: s.description,
    input: s.inputJson,
    riskTier: s.riskTier,
    requiresApproval: s.requiresApproval,
    approvalHash: s.approvalHash,
    approvedAt: s.approvedAt ? s.approvedAt.toISOString() : null,
    status: s.status,
    output: s.outputJson,
    verificationNote: s.verificationNote,
    injectionSignals: Array.isArray(s.injectionSignalsJson)
      ? (s.injectionSignalsJson as string[])
      : [],
    errorMessage: s.errorMessage,
    startedAt: s.startedAt ? s.startedAt.toISOString() : null,
    endedAt: s.endedAt ? s.endedAt.toISOString() : null,
  };
}

export async function getAutopilotSnapshot(workspaceId: string, ownerUserId: string) {
  const [grants, runs, files] = await Promise.all([
    db.autopilotScopeGrant.findMany({
      where: { workspaceId, ownerUserId, revokedAt: null },
      orderBy: { createdAt: "desc" },
    }),
    db.autopilotRun.findMany({
      where: { workspaceId, ownerUserId },
      include: { steps: { orderBy: { stepIndex: "asc" } } },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
    listScopedFiles(workspaceId, ownerUserId, ".").catch(() => ({
      entries: [],
      rootNote: "Scoped sandbox ready.",
    })),
  ]);

  return {
    grants: grants.map((g) => ({
      id: g.id,
      scopeType: g.scopeType,
      scopeValue: g.scopeValue,
      permissionLevel: g.permissionLevel,
      expiresAt: g.expiresAt ? g.expiresAt.toISOString() : null,
      createdAt: g.createdAt.toISOString(),
    })),
    runs: runs.map((r) => ({
      id: r.id,
      mode: r.mode,
      requestText: r.requestText,
      planSummary: r.planSummary,
      status: r.status,
      currentStepIndex: r.currentStepIndex,
      verifiedResult: r.verifiedResultJson,
      errorMessage: r.errorMessage,
      startedAt: r.startedAt ? r.startedAt.toISOString() : null,
      endedAt: r.endedAt ? r.endedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
      steps: r.steps.map(serializeStep),
    })),
    sandboxFiles: files.entries,
    desktopCompanionNote:
      "Browser agent runs read-only fetches on explicitly granted HTTPS domains. Full OS / desktop control requires explicit Phase E2 Desktop Companion pairing.",
  };
}

export async function grantAutopilotScope(
  workspaceId: string,
  ownerUserId: string,
  input: {
    scopeType: "DIRECTORY" | "DOMAIN";
    scopeValue: string;
    permissionLevel: "READ" | "PREPARE" | "CONFIRMED_EXECUTION" | "SCOPED_AUTOMATION";
    expiresAt?: string | null;
  },
) {
  const cleaned = input.scopeValue.trim().toLowerCase();
  if (input.scopeType === "DOMAIN") {
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(cleaned) || cleaned.includes("..")) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Enter a valid public domain (e.g. example.com).",
        400,
      );
    }
  }

  const row = await db.autopilotScopeGrant.upsert({
    where: {
      workspaceId_ownerUserId_scopeType_scopeValue: {
        workspaceId,
        ownerUserId,
        scopeType: input.scopeType,
        scopeValue: cleaned,
      },
    },
    update: {
      permissionLevel: input.permissionLevel,
      expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
      revokedAt: null,
    },
    create: {
      workspaceId,
      ownerUserId,
      scopeType: input.scopeType,
      scopeValue: cleaned,
      permissionLevel: input.permissionLevel,
      expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
    },
  });

  await recordAuditEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: "autopilot.scope_granted",
    entityType: "AutopilotScopeGrant",
    entityId: row.id,
    result: "SUCCESS",
    metadata: {
      scopeType: row.scopeType,
      scopeValue: row.scopeValue,
      permissionLevel: row.permissionLevel,
    },
  });

  return {
    id: row.id,
    scopeType: row.scopeType,
    scopeValue: row.scopeValue,
    permissionLevel: row.permissionLevel,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function revokeAutopilotScope(workspaceId: string, ownerUserId: string, id: string) {
  const existing = await db.autopilotScopeGrant.findFirst({
    where: { id, workspaceId, ownerUserId, revokedAt: null },
    select: { id: true, scopeType: true, scopeValue: true },
  });
  if (!existing) throw new AppError("NOT_FOUND", "Scope grant not found.", 404);
  await db.autopilotScopeGrant.update({ where: { id }, data: { revokedAt: new Date() } });
  await recordAuditEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: "autopilot.scope_revoked",
    entityType: "AutopilotScopeGrant",
    entityId: id,
    result: "SUCCESS",
    metadata: { scopeType: existing.scopeType, scopeValue: existing.scopeValue },
  });
  return { revoked: true, id };
}

export async function createAutopilotRun(
  workspaceId: string,
  ownerUserId: string,
  input: {
    mode: "ASK" | "PLAN" | "PREPARE" | "EXECUTE" | "MONITOR";
    requestText: string;
    steps: Array<{ toolName: string; description: string; input: Record<string, unknown> }>;
  },
) {
  const created = await db.autopilotRun.create({
    data: {
      workspaceId,
      ownerUserId,
      mode: input.mode,
      requestText: input.requestText,
      planSummary: `${input.steps.length} planned step(s) in ${input.mode} mode.`,
      status: "PLAN_READY",
    },
  });

  for (let i = 0; i < input.steps.length; i += 1) {
    const step = input.steps[i]!;
    const policy = RISK_POLICY[step.toolName] ?? {
      riskTier: "CRITICAL" as const,
      requiresApproval: true,
    };
    const approvalHash = policy.requiresApproval
      ? computeAutopilotApprovalHash({
          runId: created.id,
          stepIndex: i,
          toolName: step.toolName,
          inputJson: step.input,
        })
      : null;

    await db.autopilotStep.create({
      data: {
        runId: created.id,
        stepIndex: i,
        toolName: step.toolName,
        description: step.description,
        inputJson: step.input as unknown as Prisma.InputJsonValue,
        riskTier: policy.riskTier,
        requiresApproval: policy.requiresApproval,
        approvalHash,
        status: policy.requiresApproval ? "AWAITING_APPROVAL" : "PENDING",
      },
    });
  }

  const withSteps = await db.autopilotRun.findUniqueOrThrow({
    where: { id: created.id },
    include: { steps: { orderBy: { stepIndex: "asc" } } },
  });

  await recordAuditEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: "autopilot.run_created",
    entityType: "AutopilotRun",
    entityId: created.id,
    result: "SUCCESS",
    metadata: { mode: input.mode, stepCount: input.steps.length },
  });

  return {
    id: withSteps.id,
    mode: withSteps.mode,
    requestText: withSteps.requestText,
    planSummary: withSteps.planSummary,
    status: withSteps.status,
    currentStepIndex: withSteps.currentStepIndex,
    steps: withSteps.steps.map(serializeStep),
  };
}

async function getAllowedDomains(workspaceId: string, ownerUserId: string): Promise<string[]> {
  const grants = await db.autopilotScopeGrant.findMany({
    where: {
      workspaceId,
      ownerUserId,
      scopeType: "DOMAIN",
      revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    select: { scopeValue: true },
  });
  return grants.map((g) => g.scopeValue);
}

async function executeSingleStep(
  workspaceId: string,
  ownerUserId: string,
  step: AutopilotStep,
): Promise<{ output: unknown; verificationNote: string; injectionSignals: string[] }> {
  const args = (step.inputJson ?? {}) as Record<string, unknown>;
  switch (step.toolName) {
    case "file.list": {
      const out = await listScopedFiles(workspaceId, ownerUserId, String(args.dir ?? "."));
      return {
        output: out,
        verificationNote: `Verified ${out.entries.length} scoped sandbox item(s).`,
        injectionSignals: [],
      };
    }
    case "file.create_folder": {
      const out = await createScopedFolder(workspaceId, ownerUserId, String(args.path ?? ""));
      return {
        output: out,
        verificationNote: `Verified folder created at "${out.created}".`,
        injectionSignals: [],
      };
    }
    case "file.write": {
      const out = await writeScopedFile(
        workspaceId,
        ownerUserId,
        String(args.path ?? ""),
        String(args.content ?? ""),
        false,
      );
      return {
        output: out,
        verificationNote: `Verified file "${out.path}" (${out.sizeBytes} bytes).`,
        injectionSignals: [],
      };
    }
    case "file.read": {
      const out = await readScopedFile(workspaceId, ownerUserId, String(args.path ?? ""));
      return {
        output: out,
        verificationNote: `Read "${out.path}" framed as untrusted data.`,
        injectionSignals: out.injectionSignals,
      };
    }
    case "file.copy": {
      const out = await copyScopedFile(
        workspaceId,
        ownerUserId,
        String(args.from ?? ""),
        String(args.to ?? ""),
      );
      return {
        output: out,
        verificationNote: `Verified copied "${out.from}" → "${out.to}".`,
        injectionSignals: [],
      };
    }
    case "file.move": {
      const out = await moveScopedFile(
        workspaceId,
        ownerUserId,
        String(args.from ?? ""),
        String(args.to ?? ""),
      );
      return {
        output: out,
        verificationNote: `Verified moved "${out.from}" → "${out.to}".`,
        injectionSignals: [],
      };
    }
    case "file.delete": {
      const out = await deleteScopedFile(workspaceId, ownerUserId, String(args.path ?? ""));
      return {
        output: out,
        verificationNote: `Verified deleted "${out.deleted}".`,
        injectionSignals: [],
      };
    }
    case "file.find_duplicates": {
      const out = await findScopedDuplicates(workspaceId, ownerUserId);
      return {
        output: out,
        verificationNote: `Reported ${out.duplicateGroups.length} duplicate group(s) without auto-deleting.`,
        injectionSignals: [],
      };
    }
    case "browser.fetch_public": {
      const allowedDomains = await getAllowedDomains(workspaceId, ownerUserId);
      const out = await fetchAllowlistedPublicPage(String(args.url ?? ""), allowedDomains);
      return {
        output: out,
        verificationNote: out.securityGateDetected
          ? `Halted cleanly on ${out.securityGateDetected}.`
          : `Fetched HTTP ${out.httpStatus} from ${out.host} (untrusted data framed).`,
        injectionSignals: out.injectionSignals,
      };
    }
    default:
      throw new AppError("FORBIDDEN", `Unauthorized Autopilot tool "${step.toolName}".`, 403);
  }
}

export async function advanceAutopilotRun(workspaceId: string, ownerUserId: string, runId: string) {
  const run = await db.autopilotRun.findFirst({
    where: { id: runId, workspaceId, ownerUserId },
    include: { steps: { orderBy: { stepIndex: "asc" } } },
  });
  if (!run) throw new AppError("NOT_FOUND", "Autopilot run not found.", 404);

  if (run.status === "PAUSED" || run.status === "CANCELLED" || run.status === "SUCCEEDED") {
    return run;
  }

  // Ensure valid transition to RUNNING
  if (run.status !== "RUNNING") {
    assertAutopilotTransition(run.status, "RUNNING");
    await db.autopilotRun.update({
      where: { id: run.id },
      data: { status: "RUNNING", startedAt: run.startedAt ?? new Date() },
    });
  }

  for (const step of run.steps) {
    if (step.status === "SUCCEEDED" || step.status === "SKIPPED" || step.status === "REJECTED") {
      continue;
    }

    if (step.requiresApproval && !step.approvedAt) {
      await db.autopilotRun.update({
        where: { id: run.id },
        data: { status: "AWAITING_APPROVAL", currentStepIndex: step.stepIndex },
      });
      return db.autopilotRun.findUniqueOrThrow({
        where: { id: run.id },
        include: { steps: { orderBy: { stepIndex: "asc" } } },
      });
    }

    const startedAt = new Date();
    await db.autopilotStep.update({
      where: { id: step.id },
      data: { status: "RUNNING", startedAt },
    });

    try {
      const result = await executeSingleStep(workspaceId, ownerUserId, step);
      await db.autopilotStep.update({
        where: { id: step.id },
        data: {
          status: "SUCCEEDED",
          outputJson: redactAgentPayload(result.output) as Prisma.InputJsonValue,
          verificationNote: result.verificationNote,
          injectionSignalsJson: result.injectionSignals as unknown as Prisma.InputJsonValue,
          endedAt: new Date(),
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Step execution failed.";
      await db.autopilotStep.update({
        where: { id: step.id },
        data: { status: "FAILED", errorMessage: message, endedAt: new Date() },
      });
      await db.autopilotRun.update({
        where: { id: run.id },
        data: { status: "FAILED", errorMessage: message, endedAt: new Date() },
      });
      await recordAuditEvent({
        workspaceId,
        actorUserId: ownerUserId,
        action: "autopilot.step_failed",
        entityType: "AutopilotRun",
        entityId: run.id,
        result: "FAILURE",
        metadata: { toolName: step.toolName, stepIndex: step.stepIndex },
      });
      return db.autopilotRun.findUniqueOrThrow({
        where: { id: run.id },
        include: { steps: { orderBy: { stepIndex: "asc" } } },
      });
    }
  }

  // All steps done -> VERIFYING -> SUCCEEDED
  await db.autopilotRun.update({
    where: { id: run.id },
    data: { status: "VERIFYING" },
  });
  const finalSteps = await db.autopilotStep.findMany({
    where: { runId: run.id },
    orderBy: { stepIndex: "asc" },
  });
  const succeededCount = finalSteps.filter((s) => s.status === "SUCCEEDED").length;
  const rejectedCount = finalSteps.filter((s) => s.status === "REJECTED").length;

  await db.autopilotRun.update({
    where: { id: run.id },
    data: {
      status: "SUCCEEDED",
      verifiedResultJson: {
        succeededCount,
        rejectedCount,
        totalSteps: finalSteps.length,
      } as Prisma.InputJsonValue,
      endedAt: new Date(),
    },
  });

  await recordAuditEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: "autopilot.run_succeeded",
    entityType: "AutopilotRun",
    entityId: run.id,
    result: "SUCCESS",
    metadata: { succeededCount, rejectedCount },
  });

  return db.autopilotRun.findUniqueOrThrow({
    where: { id: run.id },
    include: { steps: { orderBy: { stepIndex: "asc" } } },
  });
}

export async function controlAutopilotRun(
  workspaceId: string,
  ownerUserId: string,
  runId: string,
  action: "start" | "pause" | "resume" | "cancel",
) {
  const run = await db.autopilotRun.findFirst({
    where: { id: runId, workspaceId, ownerUserId },
  });
  if (!run) throw new AppError("NOT_FOUND", "Autopilot run not found.", 404);

  if (action === "start" || action === "resume") {
    return advanceAutopilotRun(workspaceId, ownerUserId, runId);
  }
  const target = action === "pause" ? "PAUSED" : "CANCELLED";
  assertAutopilotTransition(run.status, target);
  await db.autopilotRun.update({
    where: { id: runId },
    data: { status: target, endedAt: target === "CANCELLED" ? new Date() : undefined },
  });
  return db.autopilotRun.findUniqueOrThrow({
    where: { id: runId },
    include: { steps: { orderBy: { stepIndex: "asc" } } },
  });
}

export async function approveAutopilotStep(
  workspaceId: string,
  ownerUserId: string,
  runId: string,
  input: { stepIndex: number; approvalHash: string; decision: "approve" | "reject" },
) {
  const run = await db.autopilotRun.findFirst({
    where: { id: runId, workspaceId, ownerUserId },
    include: { steps: { where: { stepIndex: input.stepIndex } } },
  });
  if (!run) throw new AppError("NOT_FOUND", "Autopilot run not found.", 404);
  const step = run.steps[0];
  if (!step || !step.requiresApproval || !step.approvalHash) {
    throw new AppError("CONFLICT", "Step is not awaiting approval.", 409);
  }
  if (!constantTimeHexEqual(step.approvalHash, input.approvalHash)) {
    throw new AppError("CONFLICT", "Approval hash mismatch — plan input changed.", 409);
  }

  if (input.decision === "reject") {
    await db.autopilotStep.update({
      where: { id: step.id },
      data: { status: "REJECTED", endedAt: new Date(), verificationNote: "Rejected by user." },
    });
    return advanceAutopilotRun(workspaceId, ownerUserId, runId);
  }

  await db.autopilotStep.update({
    where: { id: step.id },
    data: { approvedAt: new Date(), status: "PENDING" },
  });
  await recordAuditEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: "autopilot.step_approved",
    entityType: "AutopilotStep",
    entityId: step.id,
    result: "SUCCESS",
    metadata: { toolName: step.toolName, stepIndex: step.stepIndex },
  });
  return advanceAutopilotRun(workspaceId, ownerUserId, runId);
}
