import type {
  ApprovalDecision,
  Prisma,
  WorkflowRunStatus,
  WorkflowTriggerType,
} from "@prisma/client";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordAuditEvent } from "@/lib/audit";
import { createTask } from "@/domains/tasks/service";
import { createNote } from "@/domains/knowledge/service";
import { createReminder, dispatchDueReminders } from "@/domains/reminders/service";
import { computeActionHash, verifyActionHash } from "@/domains/agent-execution/schemas";
import { APPROVAL_TTL_MS, redactAgentPayload } from "@/domains/agent-execution/prompt-guard";
import { QUEUE_NAMES } from "@/lib/queue/constants";
import { enqueueBackgroundJob } from "@/lib/queue/producer";
import { checkRedisHealth, getWorkerHeartbeat } from "@/lib/queue/redis";
import { computeNextCronRun } from "./cron";
import { evaluateWorkflowCondition } from "./engine";
import type { CreateWorkflowInput, UpdateWorkflowInput } from "./schemas";

const workflowInclude = {
  triggers: { orderBy: { createdAt: "asc" as const } },
  steps: { orderBy: { sequence: "asc" as const } },
  _count: { select: { runs: true } },
} satisfies Prisma.WorkflowInclude;

const runInclude = {
  workflow: { select: { id: true, name: true, version: true } },
  stepRuns: {
    orderBy: { sequence: "asc" as const },
    include: { approval: true },
  },
} satisfies Prisma.WorkflowRunInclude;

type LoadedWorkflow = Prisma.WorkflowGetPayload<{ include: typeof workflowInclude }>;
type LoadedWorkflowRun = Prisma.WorkflowRunGetPayload<{ include: typeof runInclude }>;

function serializeWorkflow(wf: LoadedWorkflow) {
  return {
    id: wf.id,
    workspaceId: wf.workspaceId,
    name: wf.name,
    description: wf.description,
    enabled: wf.enabled,
    version: wf.version,
    runCount: wf._count.runs,
    nextRunAt: wf.nextRunAt ? wf.nextRunAt.toISOString() : null,
    lastRunAt: wf.lastRunAt ? wf.lastRunAt.toISOString() : null,
    createdAt: wf.createdAt.toISOString(),
    updatedAt: wf.updatedAt.toISOString(),
    triggers: wf.triggers.map((t) => ({
      id: t.id,
      triggerType: t.triggerType,
      cronExpression: t.cronExpression,
      timezone: t.timezone,
      config: t.config,
    })),
    steps: wf.steps.map((s) => ({
      id: s.id,
      sequence: s.sequence,
      name: s.name,
      stepType: s.stepType,
      config: s.config,
      failurePolicy: s.failurePolicy,
      maxRetries: s.maxRetries,
      requiresApproval: s.requiresApproval,
    })),
  };
}

function serializeWorkflowRun(run: LoadedWorkflowRun) {
  return {
    id: run.id,
    workflowId: run.workflowId,
    workflowName: run.workflow.name,
    workspaceId: run.workspaceId,
    version: run.version,
    triggerType: run.triggerType,
    status: run.status,
    idempotencyKey: run.idempotencyKey,
    attempt: run.attempt,
    errorCode: run.errorCode,
    errorMessage: run.errorMessage,
    startedAt: run.startedAt ? run.startedAt.toISOString() : null,
    completedAt: run.completedAt ? run.completedAt.toISOString() : null,
    createdAt: run.createdAt.toISOString(),
    updatedAt: run.updatedAt.toISOString(),
    stepRuns: run.stepRuns.map((sr) => ({
      id: sr.id,
      sequence: sr.sequence,
      name: sr.name,
      stepType: sr.stepType,
      status: sr.status,
      attempt: sr.attempt,
      inputSummary: sr.inputSummary,
      outputSummary: sr.outputSummary,
      errorCode: sr.errorCode,
      errorMessage: sr.errorMessage,
      startedAt: sr.startedAt ? sr.startedAt.toISOString() : null,
      completedAt: sr.completedAt ? sr.completedAt.toISOString() : null,
      approval: sr.approval
        ? {
            id: sr.approval.id,
            decision: sr.approval.decision,
            actionHash: sr.approval.actionHash,
            summary: sr.approval.summary,
            riskExplanation: sr.approval.riskExplanation,
            decidedAt: sr.approval.decidedAt ? sr.approval.decidedAt.toISOString() : null,
            expiresAt: sr.approval.expiresAt.toISOString(),
          }
        : null,
    })),
  };
}

function computeEarliestNextRun(
  triggers: Array<{
    triggerType: WorkflowTriggerType;
    cronExpression?: string | null;
    timezone?: string;
  }>,
  enabled: boolean,
  from: Date = new Date(),
): Date | null {
  if (!enabled) return null;
  let earliest: Date | null = null;
  for (const t of triggers) {
    if (t.triggerType === "SCHEDULED" && t.cronExpression) {
      const next = computeNextCronRun(t.cronExpression, from, t.timezone ?? "UTC");
      if (next && (!earliest || next < earliest)) earliest = next;
    }
  }
  return earliest;
}

async function expireStaleWorkflowApprovals(workspaceId: string, userId: string) {
  const now = new Date();
  await db.workflowApproval.updateMany({
    where: {
      workspaceId,
      requestedByUserId: userId,
      decision: "PENDING",
      expiresAt: { lte: now },
    },
    data: { decision: "EXPIRED", decidedAt: now },
  });
}

export async function listWorkflows(workspaceId: string, ownerUserId: string) {
  const rows = await db.workflow.findMany({
    where: { workspaceId, ownerUserId },
    include: workflowInclude,
    orderBy: { updatedAt: "desc" },
    take: 50,
  });
  return rows.map(serializeWorkflow);
}

export async function getWorkflowById(
  workspaceId: string,
  ownerUserId: string,
  workflowId: string,
) {
  const wf = await db.workflow.findFirst({
    where: { id: workflowId, workspaceId, ownerUserId },
    include: workflowInclude,
  });
  if (!wf) throw new AppError("NOT_FOUND", "Workflow not found.", 404);
  return serializeWorkflow(wf);
}

export async function createWorkflow(
  workspaceId: string,
  ownerUserId: string,
  input: CreateWorkflowInput,
  requestId?: string,
) {
  const nextRunAt = computeEarliestNextRun(input.triggers, input.enabled);

  const created = await db.workflow.create({
    data: {
      workspaceId,
      ownerUserId,
      name: input.name,
      description: input.description ?? null,
      enabled: input.enabled,
      version: 1,
      nextRunAt,
      triggers: {
        create: input.triggers.map((t) => ({
          triggerType: t.triggerType,
          cronExpression: t.triggerType === "SCHEDULED" ? (t.cronExpression ?? null) : null,
          timezone: t.timezone,
          config: t.config as Prisma.InputJsonValue,
        })),
      },
      steps: {
        create: input.steps.map((s, idx) => ({
          sequence: idx + 1,
          name: s.name,
          stepType: s.stepType,
          config: s.config as Prisma.InputJsonValue,
          failurePolicy: s.failurePolicy,
          maxRetries: s.maxRetries,
          requiresApproval: s.stepType === "APPROVAL_GATE" ? true : s.requiresApproval,
        })),
      },
    },
    include: workflowInclude,
  });

  await recordAuditEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: "workflow.created",
    entityType: "workflow",
    entityId: created.id,
    result: "SUCCESS",
    requestId,
    metadata: { version: created.version, stepCount: created.steps.length },
  });

  return serializeWorkflow(created);
}

export async function updateWorkflow(
  workspaceId: string,
  ownerUserId: string,
  workflowId: string,
  input: UpdateWorkflowInput,
  requestId?: string,
) {
  const existing = await db.workflow.findFirst({
    where: { id: workflowId, workspaceId, ownerUserId },
    include: { triggers: true, steps: true },
  });
  if (!existing) throw new AppError("NOT_FOUND", "Workflow not found.", 404);

  const definitionChanged = Boolean(input.triggers || input.steps);
  const effectiveEnabled = input.enabled ?? existing.enabled;
  const effectiveTriggers = input.triggers ?? existing.triggers;
  const nextRunAt = computeEarliestNextRun(effectiveTriggers, effectiveEnabled);

  const updated = await db.$transaction(async (tx) => {
    if (input.triggers) {
      await tx.workflowTrigger.deleteMany({ where: { workflowId } });
      await tx.workflowTrigger.createMany({
        data: input.triggers.map((t) => ({
          workflowId,
          triggerType: t.triggerType,
          cronExpression: t.triggerType === "SCHEDULED" ? (t.cronExpression ?? null) : null,
          timezone: t.timezone,
          config: t.config as Prisma.InputJsonValue,
        })),
      });
    }
    if (input.steps) {
      await tx.workflowStep.deleteMany({ where: { workflowId } });
      await tx.workflowStep.createMany({
        data: input.steps.map((s, idx) => ({
          workflowId,
          sequence: idx + 1,
          name: s.name,
          stepType: s.stepType,
          config: s.config as Prisma.InputJsonValue,
          failurePolicy: s.failurePolicy,
          maxRetries: s.maxRetries,
          requiresApproval: s.stepType === "APPROVAL_GATE" ? true : s.requiresApproval,
        })),
      });
    }

    return tx.workflow.update({
      where: { id: workflowId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(definitionChanged ? { version: { increment: 1 } } : {}),
        nextRunAt,
      },
      include: workflowInclude,
    });
  });

  await recordAuditEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: "workflow.updated",
    entityType: "workflow",
    entityId: workflowId,
    result: "SUCCESS",
    requestId,
    metadata: { version: updated.version, definitionChanged },
  });

  return serializeWorkflow(updated);
}

export async function deleteWorkflow(
  workspaceId: string,
  ownerUserId: string,
  workflowId: string,
  requestId?: string,
) {
  const existing = await db.workflow.findFirst({
    where: { id: workflowId, workspaceId, ownerUserId },
    select: { id: true },
  });
  if (!existing) throw new AppError("NOT_FOUND", "Workflow not found.", 404);

  await db.workflow.delete({ where: { id: workflowId } });
  await recordAuditEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: "workflow.deleted",
    entityType: "workflow",
    entityId: workflowId,
    result: "SUCCESS",
    requestId,
  });
  return { deleted: true };
}

export async function triggerWorkflowRun(input: {
  workspaceId: string;
  userId: string;
  workflowId: string;
  triggerType?: WorkflowTriggerType;
  idempotencyKey?: string;
  executeInline?: boolean;
  requestId?: string;
}) {
  const wf = await db.workflow.findFirst({
    where: {
      id: input.workflowId,
      workspaceId: input.workspaceId,
      ownerUserId: input.userId,
    },
    include: { steps: { orderBy: { sequence: "asc" } } },
  });
  if (!wf) throw new AppError("NOT_FOUND", "Workflow not found.", 404);
  if (!wf.enabled && (input.triggerType ?? "MANUAL") === "SCHEDULED") {
    throw new AppError("CONFLICT", "Workflow is disabled.", 409);
  }
  if (wf.steps.length === 0) {
    throw new AppError("VALIDATION_ERROR", "Workflow has no executable steps.", 400);
  }

  const key = input.idempotencyKey?.trim() || `wf:${wf.id}:${randomUUID()}`;
  const existingRun = await db.workflowRun.findUnique({
    where: { idempotencyKey: key },
    include: runInclude,
  });
  if (existingRun) {
    if (
      existingRun.workspaceId !== input.workspaceId ||
      existingRun.triggeredByUserId !== input.userId
    ) {
      throw new AppError("CONFLICT", "Idempotency key already used.", 409);
    }
    return {
      deduplicated: true,
      queueStatus: "DUPLICATE" as const,
      run: serializeWorkflowRun(existingRun),
    };
  }

  const expiresAt = new Date(Date.now() + APPROVAL_TTL_MS);

  const createdRunId = await db.$transaction(async (tx) => {
    const run = await tx.workflowRun.create({
      data: {
        workflowId: wf.id,
        workspaceId: input.workspaceId,
        triggeredByUserId: input.userId,
        version: wf.version,
        triggerType: input.triggerType ?? "MANUAL",
        status: "QUEUED",
        idempotencyKey: key,
      },
    });

    for (const step of wf.steps) {
      const needsApproval = step.stepType === "APPROVAL_GATE" || step.requiresApproval;
      const stepRun = await tx.workflowStepRun.create({
        data: {
          workflowRunId: run.id,
          workflowStepId: step.id,
          sequence: step.sequence,
          name: step.name,
          stepType: step.stepType,
          status: needsApproval ? "AWAITING_APPROVAL" : "PENDING",
          inputSummary: redactAgentPayload(step.config) as Prisma.InputJsonValue,
        },
      });

      if (needsApproval) {
        const actionHash = computeActionHash({
          toolName: `workflow:${step.stepType}`,
          workspaceId: input.workspaceId,
          userId: input.userId,
          params: {
            workflowId: wf.id,
            version: wf.version,
            sequence: step.sequence,
            config: step.config,
          },
        });
        await tx.workflowApproval.create({
          data: {
            workflowRunId: run.id,
            stepRunId: stepRun.id,
            requestedByUserId: input.userId,
            workspaceId: input.workspaceId,
            decision: "PENDING",
            actionHash,
            summary: `${wf.name} · Step ${step.sequence}: ${step.name}`,
            riskExplanation:
              "Workflow pause point requiring explicit user confirmation before continuing.",
            expiresAt,
          },
        });
      }
    }

    await tx.workflow.update({
      where: { id: wf.id },
      data: { lastRunAt: new Date() },
    });

    return run.id;
  });

  await recordAuditEvent({
    workspaceId: input.workspaceId,
    actorUserId: input.userId,
    action: "workflow.run.triggered",
    entityType: "workflow_run",
    entityId: createdRunId,
    result: "SUCCESS",
    requestId: input.requestId,
    metadata: { workflowId: wf.id, version: wf.version, inline: Boolean(input.executeInline) },
  });

  if (input.executeInline) {
    const run = await executeWorkflowRun({
      workflowRunId: createdRunId,
      workspaceId: input.workspaceId,
      userId: input.userId,
    });
    return { deduplicated: false, queueStatus: "INLINE" as const, run };
  }

  const enq = await enqueueBackgroundJob({
    queueName: QUEUE_NAMES.WORKFLOWS,
    jobName: "execute-workflow-run",
    idempotencyKey: `wfjob:${key}`,
    data: {
      workflowRunId: createdRunId,
      workspaceId: input.workspaceId,
      userId: input.userId,
    },
    workspaceId: input.workspaceId,
    userId: input.userId,
  });

  const run = await getWorkflowRunById({
    workflowRunId: createdRunId,
    workspaceId: input.workspaceId,
    userId: input.userId,
  });

  return { deduplicated: false, queueStatus: enq.status, queueNote: enq.note, run };
}

async function executeSingleWorkflowStep(input: {
  workspaceId: string;
  userId: string;
  workflowRunId: string;
  stepRunId: string;
  stepType: string;
  stepName: string;
  config: Record<string, unknown>;
  idempotencyKey: string;
}): Promise<{ output: Record<string, unknown>; skipRemaining?: boolean }> {
  switch (input.stepType) {
    case "CONDITION": {
      const now = new Date();
      const [openTaskCount, overdueTaskCount] = await Promise.all([
        db.task.count({
          where: {
            workspaceId: input.workspaceId,
            archivedAt: null,
            status: { in: ["INBOX", "TODO", "IN_PROGRESS", "BLOCKED"] },
          },
        }),
        db.task.count({
          where: {
            workspaceId: input.workspaceId,
            archivedAt: null,
            status: { in: ["INBOX", "TODO", "IN_PROGRESS", "BLOCKED"] },
            dueAt: { lt: now },
          },
        }),
      ]);
      const result = evaluateWorkflowCondition(input.config, {
        openTaskCount,
        overdueTaskCount,
        utcDayOfWeek: now.getUTCDay(),
      });
      return {
        output: {
          passed: result.passed,
          reason: result.reason,
          openTaskCount,
          overdueTaskCount,
        },
        skipRemaining: !result.passed,
      };
    }

    case "APPROVAL_GATE":
      return { output: { approved: true, note: "Approval verified before continuing." } };

    case "CREATE_TASK": {
      const title = String(input.config.title ?? input.stepName)
        .trim()
        .slice(0, 200);
      const priority =
        input.config.priority === "HIGH" ||
        input.config.priority === "URGENT" ||
        input.config.priority === "LOW"
          ? input.config.priority
          : "MEDIUM";
      const created = await createTask(input.workspaceId, input.userId, {
        title,
        description:
          typeof input.config.description === "string"
            ? input.config.description
            : "Created by workflow",
        status: "TODO",
        priority,
        timezone: "UTC",
      });
      return { output: { taskId: created.id, title: created.title } };
    }

    case "CREATE_NOTE": {
      const title = String(input.config.title ?? input.stepName)
        .trim()
        .slice(0, 200);
      const body = typeof input.config.body === "string" ? input.config.body : "";
      const created = await createNote(input.workspaceId, input.userId, {
        title,
        isPinned: false,
        content: {
          version: 1,
          blocks: [{ id: "blk-wf-1", type: "paragraph", text: body }],
        },
      });
      return { output: { noteId: created.id, title: created.title } };
    }

    case "CREATE_REMINDER": {
      const title = String(input.config.title ?? input.stepName)
        .trim()
        .slice(0, 180);
      const offsetMinutes =
        typeof input.config.offsetMinutes === "number"
          ? Math.max(1, Math.min(10_080, input.config.offsetMinutes))
          : 60;
      const dueAt = new Date(Date.now() + offsetMinutes * 60_000).toISOString();
      const created = await createReminder(input.workspaceId, input.userId, {
        title,
        dueAt,
        timezone: "UTC",
        channels: ["in_app"],
        idempotencyKey: `wfrem:${input.idempotencyKey}`,
      });
      return { output: { reminderId: created.id, title: created.title, dueAt: created.dueAt } };
    }

    case "SEND_NOTIFICATION": {
      const title = String(input.config.title ?? input.stepName)
        .trim()
        .slice(0, 160);
      const body =
        typeof input.config.body === "string"
          ? input.config.body.slice(0, 600)
          : "Workflow notification delivered.";
      const notifKey = `wfnotif:${input.idempotencyKey}`;
      const existing = await db.notification.findUnique({ where: { idempotencyKey: notifKey } });
      if (existing) {
        return { output: { notificationId: existing.id, deduplicated: true } };
      }
      const created = await db.notification.create({
        data: {
          workspaceId: input.workspaceId,
          userId: input.userId,
          category: "WORKFLOWS",
          title,
          body,
          relatedEntityType: "workflow_run",
          relatedEntityId: input.workflowRunId,
          deepLink: "/actions",
          idempotencyKey: notifKey,
        },
      });
      return { output: { notificationId: created.id, title: created.title } };
    }

    case "DISPATCH_REMINDERS": {
      const res = await dispatchDueReminders({
        workspaceId: input.workspaceId,
        userId: input.userId,
      });
      return { output: { ...res } };
    }

    case "SUMMARIZE_WORKSPACE": {
      const now = new Date();
      const [openTasks, overdueTasks, upcomingEvents, pendingReminders] = await Promise.all([
        db.task.count({
          where: {
            workspaceId: input.workspaceId,
            archivedAt: null,
            status: { in: ["INBOX", "TODO", "IN_PROGRESS", "BLOCKED"] },
          },
        }),
        db.task.count({
          where: {
            workspaceId: input.workspaceId,
            archivedAt: null,
            status: { in: ["INBOX", "TODO", "IN_PROGRESS", "BLOCKED"] },
            dueAt: { lt: now },
          },
        }),
        db.calendarEvent.count({
          where: {
            workspaceId: input.workspaceId,
            status: "CONFIRMED",
            startAt: { gte: now, lte: new Date(now.getTime() + 7 * 24 * 60 * 60_000) },
          },
        }),
        db.reminder.count({
          where: {
            workspaceId: input.workspaceId,
            userId: input.userId,
            status: { in: ["PENDING", "SNOOZED"] },
          },
        }),
      ]);
      const summaryText = `${openTasks} open task(s) (${overdueTasks} overdue), ${upcomingEvents} event(s) in next 7 days, ${pendingReminders} pending reminder(s).`;
      const notifKey = `wfsum:${input.idempotencyKey}`;
      await db.notification.upsert({
        where: { idempotencyKey: notifKey },
        update: {},
        create: {
          workspaceId: input.workspaceId,
          userId: input.userId,
          category: "WORKFLOWS",
          title: `Workspace Summary · ${input.stepName}`,
          body: summaryText,
          relatedEntityType: "workflow_run",
          relatedEntityId: input.workflowRunId,
          deepLink: "/overview",
          idempotencyKey: notifKey,
        },
      });
      return {
        output: { openTasks, overdueTasks, upcomingEvents, pendingReminders, summaryText },
      };
    }

    default:
      throw new AppError(
        "VALIDATION_ERROR",
        `Unsupported workflow step type: ${input.stepType}`,
        400,
      );
  }
}

export async function executeWorkflowRun(input: {
  workflowRunId: string;
  workspaceId?: string;
  userId?: string;
}) {
  const run = await db.workflowRun.findUnique({
    where: { id: input.workflowRunId },
    include: {
      workflow: {
        include: { steps: { orderBy: { sequence: "asc" } } },
      },
      stepRuns: {
        orderBy: { sequence: "asc" },
        include: { approval: true },
      },
    },
  });
  if (!run) throw new AppError("NOT_FOUND", "Workflow run not found.", 404);
  if (input.workspaceId && run.workspaceId !== input.workspaceId) {
    throw new AppError("NOT_FOUND", "Workflow run not found.", 404);
  }
  if (input.userId && run.triggeredByUserId !== input.userId) {
    throw new AppError("NOT_FOUND", "Workflow run not found.", 404);
  }

  if (run.status === "SUCCEEDED" || run.status === "FAILED" || run.status === "CANCELLED") {
    return getWorkflowRunById({
      workflowRunId: run.id,
      workspaceId: run.workspaceId,
      userId: run.triggeredByUserId,
    });
  }

  await db.workflowRun.update({
    where: { id: run.id },
    data: {
      status: "RUNNING",
      startedAt: run.startedAt ?? new Date(),
    },
  });

  await expireStaleWorkflowApprovals(run.workspaceId, run.triggeredByUserId);

  const stepDefById = new Map(run.workflow.steps.map((s) => [s.id, s]));
  let skipRest = false;

  for (const sr of run.stepRuns) {
    if (sr.status === "SUCCEEDED" || sr.status === "SKIPPED") continue;
    if (sr.status === "CANCELLED") {
      await db.workflowRun.update({
        where: { id: run.id },
        data: { status: "CANCELLED", completedAt: new Date() },
      });
      break;
    }

    const latest = await db.workflowRun.findUnique({
      where: { id: run.id },
      select: { status: true },
    });
    if (!latest || latest.status !== "RUNNING") {
      return getWorkflowRunById({
        workflowRunId: run.id,
        workspaceId: run.workspaceId,
        userId: run.triggeredByUserId,
      });
    }

    if (skipRest) {
      await db.workflowStepRun.update({
        where: { id: sr.id },
        data: {
          status: "SKIPPED",
          outputSummary: { reason: "Skipped because an earlier condition did not match." },
          completedAt: new Date(),
        },
      });
      continue;
    }

    const def = sr.workflowStepId ? stepDefById.get(sr.workflowStepId) : undefined;
    const rawConfig = ((def?.config ?? sr.inputSummary) || {}) as Record<string, unknown>;
    const failurePolicy = def?.failurePolicy ?? "STOP";
    const maxRetries = failurePolicy === "RETRY" ? Math.min(3, def?.maxRetries ?? 2) : 0;

    // Check approval gate strictly before executing
    if (sr.approval) {
      const approval = await db.workflowApproval.findUnique({ where: { id: sr.approval.id } });
      if (!approval || approval.decision === "PENDING") {
        if (approval && approval.expiresAt.getTime() <= Date.now()) {
          await db.workflowApproval.update({
            where: { id: approval.id },
            data: { decision: "EXPIRED", decidedAt: new Date() },
          });
          await db.workflowStepRun.update({
            where: { id: sr.id },
            data: {
              status: "FAILED",
              errorCode: "APPROVAL_EXPIRED",
              errorMessage: "Workflow approval expired.",
              completedAt: new Date(),
            },
          });
          await db.workflowRun.update({
            where: { id: run.id },
            data: {
              status: "FAILED",
              errorCode: "APPROVAL_EXPIRED",
              errorMessage: "Workflow approval expired before execution.",
              completedAt: new Date(),
            },
          });
          return getWorkflowRunById({
            workflowRunId: run.id,
            workspaceId: run.workspaceId,
            userId: run.triggeredByUserId,
          });
        }
        await db.workflowRun.update({
          where: { id: run.id },
          data: { status: "AWAITING_APPROVAL" },
        });
        return getWorkflowRunById({
          workflowRunId: run.id,
          workspaceId: run.workspaceId,
          userId: run.triggeredByUserId,
        });
      }
      if (approval.decision !== "APPROVED") {
        await db.workflowRun.update({
          where: { id: run.id },
          data: {
            status: "CANCELLED",
            errorCode: `APPROVAL_${approval.decision}`,
            completedAt: new Date(),
          },
        });
        return getWorkflowRunById({
          workflowRunId: run.id,
          workspaceId: run.workspaceId,
          userId: run.triggeredByUserId,
        });
      }
    }

    let stepOk = false;
    let lastErrorCode = "INTERNAL_ERROR";
    let lastErrorMessage = "Step failed.";
    let attempts = sr.attempt;

    for (let tryIdx = 0; tryIdx <= maxRetries; tryIdx += 1) {
      attempts += 1;
      await db.workflowStepRun.update({
        where: { id: sr.id },
        data: { status: "RUNNING", attempt: attempts, startedAt: new Date() },
      });

      try {
        const res = await executeSingleWorkflowStep({
          workspaceId: run.workspaceId,
          userId: run.triggeredByUserId,
          workflowRunId: run.id,
          stepRunId: sr.id,
          stepType: sr.stepType,
          stepName: sr.name,
          config: rawConfig,
          idempotencyKey: `${run.idempotencyKey}:${sr.sequence}`,
        });
        await db.workflowStepRun.update({
          where: { id: sr.id },
          data: {
            status: "SUCCEEDED",
            attempt: attempts,
            outputSummary: redactAgentPayload(res.output) as Prisma.InputJsonValue,
            errorCode: null,
            errorMessage: null,
            completedAt: new Date(),
          },
        });
        if (res.skipRemaining) skipRest = true;
        stepOk = true;
        break;
      } catch (err) {
        lastErrorCode = err instanceof AppError ? err.code : "STEP_ERROR";
        lastErrorMessage =
          err instanceof Error ? err.message.slice(0, 300) : "Step execution failed.";
      }
    }

    if (!stepOk) {
      await db.workflowStepRun.update({
        where: { id: sr.id },
        data: {
          status: "FAILED",
          attempt: attempts,
          errorCode: lastErrorCode,
          errorMessage: lastErrorMessage,
          completedAt: new Date(),
        },
      });
      if (failurePolicy !== "CONTINUE") {
        await db.workflowRun.update({
          where: { id: run.id },
          data: {
            status: "FAILED",
            errorCode: lastErrorCode,
            errorMessage: `Step "${sr.name}" failed: ${lastErrorMessage}`,
            completedAt: new Date(),
          },
        });
        return getWorkflowRunById({
          workflowRunId: run.id,
          workspaceId: run.workspaceId,
          userId: run.triggeredByUserId,
        });
      }
    }
  }

  const finalStatus: WorkflowRunStatus = "SUCCEEDED";
  await db.workflowRun.update({
    where: { id: run.id },
    data: { status: finalStatus, errorCode: null, errorMessage: null, completedAt: new Date() },
  });

  return getWorkflowRunById({
    workflowRunId: run.id,
    workspaceId: run.workspaceId,
    userId: run.triggeredByUserId,
  });
}

export async function listWorkflowRuns(input: {
  workspaceId: string;
  userId: string;
  workflowId?: string;
}) {
  await expireStaleWorkflowApprovals(input.workspaceId, input.userId);
  const rows = await db.workflowRun.findMany({
    where: {
      workspaceId: input.workspaceId,
      triggeredByUserId: input.userId,
      ...(input.workflowId ? { workflowId: input.workflowId } : {}),
    },
    include: runInclude,
    orderBy: { createdAt: "desc" },
    take: 40,
  });
  return rows.map(serializeWorkflowRun);
}

export async function getWorkflowRunById(input: {
  workflowRunId: string;
  workspaceId: string;
  userId: string;
}) {
  await expireStaleWorkflowApprovals(input.workspaceId, input.userId);
  const run = await db.workflowRun.findFirst({
    where: {
      id: input.workflowRunId,
      workspaceId: input.workspaceId,
      triggeredByUserId: input.userId,
    },
    include: runInclude,
  });
  if (!run) throw new AppError("NOT_FOUND", "Workflow run not found.", 404);
  return serializeWorkflowRun(run);
}

export async function cancelWorkflowRun(input: {
  workflowRunId: string;
  workspaceId: string;
  userId: string;
  requestId?: string;
}) {
  const run = await db.workflowRun.findFirst({
    where: {
      id: input.workflowRunId,
      workspaceId: input.workspaceId,
      triggeredByUserId: input.userId,
    },
  });
  if (!run) throw new AppError("NOT_FOUND", "Workflow run not found.", 404);
  if (run.status === "SUCCEEDED" || run.status === "FAILED" || run.status === "CANCELLED") {
    throw new AppError("CONFLICT", `Workflow run is already ${run.status}.`, 409);
  }

  const now = new Date();
  await db.$transaction([
    db.workflowApproval.updateMany({
      where: { workflowRunId: run.id, decision: "PENDING" },
      data: { decision: "EXPIRED", decidedAt: now },
    }),
    db.workflowStepRun.updateMany({
      where: {
        workflowRunId: run.id,
        status: { in: ["PENDING", "RUNNING", "AWAITING_APPROVAL"] },
      },
      data: { status: "CANCELLED", errorCode: "CANCELLED", completedAt: now },
    }),
    db.workflowRun.update({
      where: { id: run.id },
      data: {
        status: "CANCELLED",
        errorCode: "RUN_CANCELLED",
        errorMessage: "Cancelled by user.",
        completedAt: now,
      },
    }),
  ]);

  await recordAuditEvent({
    workspaceId: input.workspaceId,
    actorUserId: input.userId,
    action: "workflow.run.cancelled",
    entityType: "workflow_run",
    entityId: run.id,
    result: "SUCCESS",
    requestId: input.requestId,
  });

  return getWorkflowRunById(input);
}

export async function approveWorkflowStep(input: {
  workflowRunId: string;
  approvalId: string;
  actionHash: string;
  workspaceId: string;
  userId: string;
  requestId?: string;
}) {
  await expireStaleWorkflowApprovals(input.workspaceId, input.userId);
  const approval = await db.workflowApproval.findFirst({
    where: {
      id: input.approvalId,
      workflowRunId: input.workflowRunId,
      workspaceId: input.workspaceId,
      requestedByUserId: input.userId,
    },
  });
  if (!approval) throw new AppError("NOT_FOUND", "Workflow approval not found.", 404);
  if (approval.decision !== "PENDING") {
    throw new AppError("CONFLICT", `Approval is already ${approval.decision}.`, 409);
  }
  if (!verifyActionHash(approval.actionHash, input.actionHash)) {
    throw new AppError("CONFLICT", "Approval action hash mismatch.", 409);
  }

  const claimed = await db.workflowApproval.updateMany({
    where: {
      id: approval.id,
      decision: "PENDING" as ApprovalDecision,
      expiresAt: { gt: new Date() },
    },
    data: { decision: "APPROVED", decidedAt: new Date() },
  });
  if (claimed.count !== 1) {
    throw new AppError("CONFLICT", "Approval already processed or expired.", 409);
  }

  await db.workflowStepRun.update({
    where: { id: approval.stepRunId },
    data: { status: "PENDING" },
  });

  await recordAuditEvent({
    workspaceId: input.workspaceId,
    actorUserId: input.userId,
    action: "workflow.approval.approved",
    entityType: "workflow_approval",
    entityId: approval.id,
    result: "SUCCESS",
    requestId: input.requestId,
  });

  return executeWorkflowRun({
    workflowRunId: input.workflowRunId,
    workspaceId: input.workspaceId,
    userId: input.userId,
  });
}

export async function rejectWorkflowStep(input: {
  workflowRunId: string;
  approvalId: string;
  reason?: string;
  workspaceId: string;
  userId: string;
  requestId?: string;
}) {
  const approval = await db.workflowApproval.findFirst({
    where: {
      id: input.approvalId,
      workflowRunId: input.workflowRunId,
      workspaceId: input.workspaceId,
      requestedByUserId: input.userId,
    },
  });
  if (!approval) throw new AppError("NOT_FOUND", "Workflow approval not found.", 404);
  if (approval.decision !== "PENDING") {
    throw new AppError("CONFLICT", `Approval is already ${approval.decision}.`, 409);
  }

  await db.workflowApproval.update({
    where: { id: approval.id },
    data: { decision: "REJECTED", decidedAt: new Date() },
  });

  return cancelWorkflowRun({
    workflowRunId: input.workflowRunId,
    workspaceId: input.workspaceId,
    userId: input.userId,
    requestId: input.requestId,
  });
}

export async function listBackgroundJobs(workspaceId: string) {
  const rows = await db.backgroundJobRecord.findMany({
    where: {
      OR: [{ workspaceId }, { workspaceId: null, userId: null }],
    },
    orderBy: { createdAt: "desc" },
    take: 40,
  });
  return rows.map((r) => ({
    id: r.id,
    queueName: r.queueName,
    jobName: r.jobName,
    status: r.status,
    attempts: r.attempts,
    maxAttempts: r.maxAttempts,
    lastError: r.lastError,
    payloadSummary: r.payloadSummary,
    resultSummary: r.resultSummary,
    createdAt: r.createdAt.toISOString(),
    completedAt: r.completedAt ? r.completedAt.toISOString() : null,
  }));
}

export async function getWorkerQueueStatus(workspaceId: string) {
  const [redis, worker, statusCounts] = await Promise.all([
    checkRedisHealth(),
    getWorkerHeartbeat(),
    db.backgroundJobRecord.groupBy({
      by: ["status"],
      where: {
        OR: [{ workspaceId }, { workspaceId: null, userId: null }],
      },
      _count: { _all: true },
    }),
  ]);

  const counts: Record<string, number> = {};
  for (const row of statusCounts) {
    counts[row.status] = row._count._all;
  }

  return {
    redis,
    worker,
    counts: {
      queued: counts.QUEUED ?? 0,
      running: counts.RUNNING ?? 0,
      completed: counts.COMPLETED ?? 0,
      failed: counts.FAILED ?? 0,
      deadLetter: counts.DEAD_LETTER ?? 0,
      redisUnavailable: counts.REDIS_UNAVAILABLE ?? 0,
    },
  };
}
