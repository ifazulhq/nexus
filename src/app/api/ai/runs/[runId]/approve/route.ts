import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { approveAgentStepSchema } from "@/domains/agent-execution/schemas";
import { approveAgentStep } from "@/domains/agent-execution/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ runId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { runId } = await context.params;
    const body = await request.json();
    const parsed = approveAgentStepSchema.parse(body);

    const { session, workspaceId, role } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );

    const run = await approveAgentStep({
      runId,
      approvalId: parsed.approvalId,
      actionHash: parsed.actionHash,
      workspaceId,
      userId: session.userId,
      role,
      requestId,
    });

    return jsonSuccess(run, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
