import { z } from "zod";
import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { QUEUE_NAMES } from "@/lib/queue/constants";
import { enqueueBackgroundJob } from "@/lib/queue/producer";
import { getWorkerQueueStatus, listBackgroundJobs } from "@/domains/workflows/service";

export const dynamic = "force-dynamic";

const enqueueManualJobSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    jobName: z.enum(["dispatch-due-reminders", "cleanup-retention", "ai-workspace-summary"]),
  })
  .strict();

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    const { workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const [status, jobs] = await Promise.all([
      getWorkerQueueStatus(workspaceId),
      listBackgroundJobs(workspaceId),
    ]);
    return jsonSuccess({ status, jobs }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const parsed = enqueueManualJobSchema.parse(body);

    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );

    const queueName =
      parsed.jobName === "dispatch-due-reminders"
        ? QUEUE_NAMES.REMINDERS
        : parsed.jobName === "ai-workspace-summary"
          ? QUEUE_NAMES.AI_TASKS
          : QUEUE_NAMES.MAINTENANCE;

    const res = await enqueueBackgroundJob({
      queueName,
      jobName: parsed.jobName,
      idempotencyKey: `manual:${parsed.jobName}:${workspaceId}:${session.userId}:${Date.now()}`,
      data: { workspaceId, userId: session.userId },
      workspaceId,
      userId: session.userId,
    });

    return jsonSuccess(res, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
