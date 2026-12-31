import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import {
  approveWorkflowStep,
  cancelWorkflowRun,
  createWorkflow,
  deleteWorkflow,
  getWorkflowById,
  rejectWorkflowStep,
  triggerWorkflowRun,
  updateWorkflow,
} from "@/domains/workflows/service";
import { executeBackgroundJob } from "@/lib/queue/handlers";
import { recordDeadLetterJob } from "@/lib/queue/producer";

describe("Phase C2 Workflows, Idempotency, Dead-Letter & Cross-Tenant Isolation (live PostgreSQL)", () => {
  const suffix = randomUUID().slice(0, 8);
  let userAId = "";
  let userBId = "";
  let wsAId = "";
  let wsBId = "";

  beforeAll(async () => {
    const [uA, uB] = await Promise.all([
      db.user.create({ data: { email: `c2-a-${suffix}@test.local`, name: "C2 Alpha" } }),
      db.user.create({ data: { email: `c2-b-${suffix}@test.local`, name: "C2 Beta" } }),
    ]);
    userAId = uA.id;
    userBId = uB.id;
    await ensureUserBootstrapped({ userId: userAId, name: uA.name, email: uA.email });
    await ensureUserBootstrapped({ userId: userBId, name: uB.name, email: uB.email });

    const [pA, pB] = await Promise.all([
      db.workspace.findFirstOrThrow({ where: { ownerUserId: userAId, type: "PERSONAL" } }),
      db.workspace.findFirstOrThrow({ where: { ownerUserId: userBId, type: "PERSONAL" } }),
    ]);
    wsAId = pA.id;
    wsBId = pB.id;
  });

  afterAll(async () => {
    await db.backgroundJobRecord.deleteMany({
      where: {
        OR: [
          { workspaceId: wsAId },
          { workspaceId: wsBId },
          { idempotencyKey: { contains: suffix } },
        ],
      },
    });
    const ids = [userAId, userBId].filter(Boolean);
    if (ids.length > 0) {
      await db.auditLog.deleteMany({ where: { actorUserId: { in: ids } } });
      await db.activityEvent.deleteMany({ where: { actorUserId: { in: ids } } });
      await db.workspace.deleteMany({ where: { ownerUserId: { in: ids } } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
    }
    await db.$disconnect();
  });

  it("increments workflow version on step edits and deduplicates duplicate idempotency keys", async () => {
    const taskTitle = `WF Task ${suffix}`;
    const created = await createWorkflow(wsAId, userAId, {
      name: `Digest ${suffix}`,
      description: "Test workflow",
      enabled: true,
      triggers: [{ triggerType: "MANUAL", timezone: "UTC", config: {} }],
      steps: [
        {
          name: "Summarize",
          stepType: "SUMMARIZE_WORKSPACE",
          failurePolicy: "RETRY",
          maxRetries: 2,
          requiresApproval: false,
          config: {},
        },
        {
          name: "Follow-up task",
          stepType: "CREATE_TASK",
          failurePolicy: "STOP",
          maxRetries: 0,
          requiresApproval: false,
          config: { title: taskTitle },
        },
      ],
    });
    expect(created.version).toBe(1);

    const updated = await updateWorkflow(wsAId, userAId, created.id, {
      steps: created.steps.map((s) => ({
        name: s.name,
        stepType: s.stepType,
        failurePolicy: s.failurePolicy,
        maxRetries: s.maxRetries,
        requiresApproval: s.requiresApproval,
        config: s.config as Record<string, unknown>,
      })),
    });
    expect(updated.version).toBe(2);

    const idempKey = `dedup-${suffix}`;
    const first = await triggerWorkflowRun({
      workspaceId: wsAId,
      userId: userAId,
      workflowId: created.id,
      idempotencyKey: idempKey,
      executeInline: true,
    });
    expect(first.deduplicated).toBe(false);
    expect(first.run.status).toBe("SUCCEEDED");
    expect(first.run.version).toBe(2);

    // Duplicate dispatch with identical idempotency key returns original run without duplicating task
    const second = await triggerWorkflowRun({
      workspaceId: wsAId,
      userId: userAId,
      workflowId: created.id,
      idempotencyKey: idempKey,
      executeInline: true,
    });
    expect(second.deduplicated).toBe(true);
    expect(second.run.id).toBe(first.run.id);

    const createdTasks = await db.task.count({ where: { workspaceId: wsAId, title: taskTitle } });
    expect(createdTasks).toBe(1);
  });

  it("skips downstream steps cleanly when CONDITION evaluates false", async () => {
    const wf = await createWorkflow(wsBId, userBId, {
      name: `Conditional ${suffix}`,
      enabled: true,
      triggers: [{ triggerType: "MANUAL", timezone: "UTC", config: {} }],
      steps: [
        {
          name: "Check overdue",
          stepType: "CONDITION",
          failurePolicy: "STOP",
          maxRetries: 0,
          requiresApproval: false,
          config: { operator: "has_overdue_tasks" },
        },
        {
          name: "Should skip",
          stepType: "CREATE_TASK",
          failurePolicy: "STOP",
          maxRetries: 0,
          requiresApproval: false,
          config: { title: `ShouldNotExist ${suffix}` },
        },
      ],
    });

    const res = await triggerWorkflowRun({
      workspaceId: wsBId,
      userId: userBId,
      workflowId: wf.id,
      executeInline: true,
    });
    expect(res.run.status).toBe("SUCCEEDED");
    expect(res.run.stepRuns[1]?.status).toBe("SKIPPED");
    expect(
      await db.task.count({ where: { workspaceId: wsBId, title: `ShouldNotExist ${suffix}` } }),
    ).toBe(0);
  });

  it("pauses on APPROVAL_GATE, rejects wrong hash, supports approve & reject & cancel", async () => {
    const wf = await createWorkflow(wsAId, userAId, {
      name: `Gated WF ${suffix}`,
      enabled: true,
      triggers: [{ triggerType: "MANUAL", timezone: "UTC", config: {} }],
      steps: [
        {
          name: "Confirm first",
          stepType: "APPROVAL_GATE",
          failurePolicy: "STOP",
          maxRetries: 0,
          requiresApproval: true,
          config: {},
        },
        {
          name: "Notify",
          stepType: "SEND_NOTIFICATION",
          failurePolicy: "STOP",
          maxRetries: 0,
          requiresApproval: false,
          config: { title: `Approved Notice ${suffix}` },
        },
      ],
    });

    const run1 = await triggerWorkflowRun({
      workspaceId: wsAId,
      userId: userAId,
      workflowId: wf.id,
      executeInline: true,
    });
    expect(run1.run.status).toBe("AWAITING_APPROVAL");
    const approval1 = run1.run.stepRuns[0]!.approval!;

    // Wrong hash blocked
    await expect(
      approveWorkflowStep({
        workflowRunId: run1.run.id,
        approvalId: approval1.id,
        actionHash: "f".repeat(64),
        workspaceId: wsAId,
        userId: userAId,
      }),
    ).rejects.toThrow(/hash mismatch/i);

    // Valid hash succeeds
    const done = await approveWorkflowStep({
      workflowRunId: run1.run.id,
      approvalId: approval1.id,
      actionHash: approval1.actionHash,
      workspaceId: wsAId,
      userId: userAId,
    });
    expect(done.status).toBe("SUCCEEDED");

    // Reject cancels second run
    const run2 = await triggerWorkflowRun({
      workspaceId: wsAId,
      userId: userAId,
      workflowId: wf.id,
      executeInline: true,
    });
    const rejected = await rejectWorkflowStep({
      workflowRunId: run2.run.id,
      approvalId: run2.run.stepRuns[0]!.approval!.id,
      workspaceId: wsAId,
      userId: userAId,
    });
    expect(rejected.status).toBe("CANCELLED");

    // Cancel cancels third run
    const run3 = await triggerWorkflowRun({
      workspaceId: wsAId,
      userId: userAId,
      workflowId: wf.id,
      executeInline: true,
    });
    const cancelled = await cancelWorkflowRun({
      workflowRunId: run3.run.id,
      workspaceId: wsAId,
      userId: userAId,
    });
    expect(cancelled.status).toBe("CANCELLED");
  });

  it("enforces strict cross-tenant isolation and records dead-lettered background jobs", async () => {
    const wfA = await createWorkflow(wsAId, userAId, {
      name: `Private WF ${suffix}`,
      enabled: true,
      triggers: [{ triggerType: "MANUAL", timezone: "UTC", config: {} }],
      steps: [
        {
          name: "Digest",
          stepType: "SUMMARIZE_WORKSPACE",
          failurePolicy: "STOP",
          maxRetries: 0,
          requiresApproval: false,
          config: {},
        },
      ],
    });

    await expect(getWorkflowById(wsBId, userBId, wfA.id)).rejects.toThrow(/not found/i);
    await expect(deleteWorkflow(wsBId, userBId, wfA.id)).rejects.toThrow(/not found/i);
    await expect(
      triggerWorkflowRun({ workspaceId: wsAId, userId: userBId, workflowId: wfA.id }),
    ).rejects.toThrow(/not found/i);

    const ocrRes = await executeBackgroundJob({
      jobName: "run-ocr-hook",
      data: {},
      attemptsMade: 1,
    });
    expect(ocrRes.status).toBe("OCR_NOT_ENABLED");

    const cleanupRes = await executeBackgroundJob({
      jobName: "cleanup-retention",
      data: {},
      attemptsMade: 1,
    });
    expect(typeof cleanupRes.expiredApprovals).toBe("number");

    const dlq = await recordDeadLetterJob({
      sourceQueue: "nexus-workflows",
      jobName: "execute-workflow-run",
      bullJobId: `dlq-${suffix}`,
      errorMessage: "Simulated exhausted retries",
      attempts: 3,
      maxAttempts: 3,
    });
    expect(dlq.status).toBe("DEAD_LETTER");
  });
});
