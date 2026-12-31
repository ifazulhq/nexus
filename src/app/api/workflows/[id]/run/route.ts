import { AppError, generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { apiRateLimiter } from "@/lib/security/rate-limit";
import { runWorkflowSchema } from "@/domains/workflows/schemas";
import { triggerWorkflowRun } from "@/domains/workflows/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const raw = await request.json().catch(() => ({}));
    const parsed = runWorkflowSchema.parse(raw);

    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );

    const rate = apiRateLimiter.check(`wf-run:${session.userId}`, 20, 60_000);
    if (!rate.allowed) {
      throw new AppError("RATE_LIMITED", "Too many workflow run requests.", 429);
    }

    const result = await triggerWorkflowRun({
      workspaceId,
      userId: session.userId,
      workflowId: id,
      triggerType: "MANUAL",
      idempotencyKey: parsed.idempotencyKey,
      executeInline: parsed.executeInline,
      requestId,
    });

    return jsonSuccess(result, { status: result.deduplicated ? 200 : 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
