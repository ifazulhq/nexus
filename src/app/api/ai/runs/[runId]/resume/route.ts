import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { runActionSchema } from "@/domains/agent-execution/schemas";
import { resumeAgentRun } from "@/domains/agent-execution/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ runId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { runId } = await context.params;
    const raw = await request.json().catch(() => ({}));
    const parsed = runActionSchema.parse(raw);

    const { session, workspaceId, role } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );

    const run = await resumeAgentRun({
      runId,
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
