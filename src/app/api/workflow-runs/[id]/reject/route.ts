import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { rejectWorkflowStepSchema } from "@/domains/workflows/schemas";
import { rejectWorkflowStep } from "@/domains/workflows/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = rejectWorkflowStepSchema.parse(body);

    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );

    const run = await rejectWorkflowStep({
      workflowRunId: id,
      approvalId: parsed.approvalId,
      reason: parsed.reason,
      workspaceId,
      userId: session.userId,
      requestId,
    });
    return jsonSuccess(run, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
