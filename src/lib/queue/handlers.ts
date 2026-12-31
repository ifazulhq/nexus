import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { dispatchDueReminders } from "@/domains/reminders/service";
import { reprocessDocument } from "@/domains/documents/service";
import { executeWorkflowRun } from "@/domains/workflows/service";
import { generateProactiveInsights } from "@/domains/create/insights";
import { redactAgentPayload } from "@/domains/agent-execution/prompt-guard";

export interface JobExecutionContext {
  jobName: string;
  data: Record<string, unknown>;
  attemptsMade: number;
  jobRecordId?: string;
}

/**
 * Shared idempotent background job dispatcher used by worker/index.ts and integration tests.
 */
export async function executeBackgroundJob(
  ctx: JobExecutionContext,
): Promise<Record<string, unknown>> {
  if (ctx.jobRecordId) {
    await db.backgroundJobRecord
      .update({
        where: { id: ctx.jobRecordId },
        data: { status: "RUNNING", attempts: ctx.attemptsMade },
      })
      .catch(() => null);
  }

  let result: Record<string, unknown>;

  switch (ctx.jobName) {
    case "dispatch-due-reminders": {
      const res = await dispatchDueReminders({
        ...(typeof ctx.data.workspaceId === "string" ? { workspaceId: ctx.data.workspaceId } : {}),
        ...(typeof ctx.data.userId === "string" ? { userId: ctx.data.userId } : {}),
      });
      result = { ...res };
      break;
    }

    case "generate-recurring-occurrences": {
      const recurringTasks = await db.task.count({
        where: { recurrenceRule: { not: null }, archivedAt: null },
      });
      const recurringEvents = await db.calendarEvent.count({
        where: { recurrenceRule: { not: null }, status: "CONFIRMED" },
      });
      result = {
        checkedRecurringTasks: recurringTasks,
        checkedRecurringEvents: recurringEvents,
        note: "Recurrence expansion runs DST-safely on calendar reads and task completion.",
      };
      break;
    }

    case "process-document-index": {
      const documentId = typeof ctx.data.documentId === "string" ? ctx.data.documentId : "";
      const workspaceId = typeof ctx.data.workspaceId === "string" ? ctx.data.workspaceId : "";
      const userId = typeof ctx.data.userId === "string" ? ctx.data.userId : "";
      if (!documentId || !workspaceId || !userId) {
        result = { skipped: true, reason: "Missing documentId/workspaceId/userId." };
        break;
      }
      const doc = await reprocessDocument(workspaceId, userId, documentId);
      result = { documentId: doc.id, extractedTextStatus: doc.extractedTextStatus };
      break;
    }

    case "run-ocr-hook": {
      result = {
        status: "OCR_NOT_ENABLED",
        note: "Automated vision OCR is not enabled in this release; manual receipt review remains required.",
      };
      break;
    }

    case "ai-workspace-summary": {
      const workspaceId = typeof ctx.data.workspaceId === "string" ? ctx.data.workspaceId : "";
      const userId = typeof ctx.data.userId === "string" ? ctx.data.userId : "";
      if (!workspaceId || !userId) {
        result = { skipped: true, reason: "Missing workspaceId/userId." };
        break;
      }
      const now = new Date();
      const [openTasks, overdueTasks] = await Promise.all([
        db.task.count({
          where: {
            workspaceId,
            archivedAt: null,
            status: { in: ["INBOX", "TODO", "IN_PROGRESS", "BLOCKED"] },
          },
        }),
        db.task.count({
          where: {
            workspaceId,
            archivedAt: null,
            status: { in: ["INBOX", "TODO", "IN_PROGRESS", "BLOCKED"] },
            dueAt: { lt: now },
          },
        }),
      ]);
      const bucket = now.toISOString().slice(0, 13);
      const idempotencyKey = `worker-summary:${workspaceId}:${userId}:${bucket}`;
      await db.notification.upsert({
        where: { idempotencyKey },
        update: {},
        create: {
          workspaceId,
          userId,
          category: "WORKFLOWS",
          title: "Scheduled Workspace Digest",
          body: `${openTasks} open task(s), ${overdueTasks} overdue.`,
          deepLink: "/overview",
          idempotencyKey,
        },
      });
      result = { openTasks, overdueTasks };
      break;
    }

    case "execute-workflow-run": {
      const workflowRunId =
        typeof ctx.data.workflowRunId === "string" ? ctx.data.workflowRunId : "";
      if (!workflowRunId) {
        throw new Error("Missing workflowRunId in job payload.");
      }
      const run = await executeWorkflowRun({
        workflowRunId,
        workspaceId: typeof ctx.data.workspaceId === "string" ? ctx.data.workspaceId : undefined,
        userId: typeof ctx.data.userId === "string" ? ctx.data.userId : undefined,
      });
      result = { workflowRunId: run.id, status: run.status };
      break;
    }

    case "generate-proactive-insights": {
      const workspaceId = typeof ctx.data.workspaceId === "string" ? ctx.data.workspaceId : "";
      const userId = typeof ctx.data.userId === "string" ? ctx.data.userId : "";
      if (!workspaceId || !userId) {
        result = { skipped: true, reason: "Missing workspaceId/userId." };
        break;
      }
      const items = await generateProactiveInsights(workspaceId, userId);
      result = { insightCount: items.length };
      break;
    }

    case "cleanup-retention": {
      const now = new Date();
      const [expiredApprovals, expiredWfApprovals, deletedVerifications] = await Promise.all([
        db.approval.updateMany({
          where: { decision: "PENDING", expiresAt: { lte: now } },
          data: { decision: "EXPIRED", decidedAt: now },
        }),
        db.workflowApproval.updateMany({
          where: { decision: "PENDING", expiresAt: { lte: now } },
          data: { decision: "EXPIRED", decidedAt: now },
        }),
        db.verification.deleteMany({
          where: { expiresAt: { lte: now } },
        }),
      ]);
      result = {
        expiredApprovals: expiredApprovals.count,
        expiredWorkflowApprovals: expiredWfApprovals.count,
        deletedVerifications: deletedVerifications.count,
      };
      break;
    }

    default:
      throw new Error(`Unknown background job name: ${ctx.jobName}`);
  }

  if (ctx.jobRecordId) {
    await db.backgroundJobRecord
      .update({
        where: { id: ctx.jobRecordId },
        data: {
          status: "COMPLETED",
          attempts: ctx.attemptsMade,
          resultSummary: redactAgentPayload(result) as Prisma.InputJsonValue,
          lastError: null,
          completedAt: new Date(),
        },
      })
      .catch(() => null);
  }

  return result;
}
