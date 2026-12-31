import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { rejectAgentStepSchema } from "@/domains/agent-execution/schemas";
import { rejectAgentStep } from "@/domains/agent-execution/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ runId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { runId } = await context.params;
    const body = await request.json();
    const parsed = rejectAgentStepSchema.parse(body);

    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );

    const run = await rejectAgentStep({
      runId,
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
