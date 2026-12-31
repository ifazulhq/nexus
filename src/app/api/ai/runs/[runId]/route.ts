import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { getAgentRunById } from "@/domains/agent-execution/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ runId: string }> }) {
  const requestId = generateRequestId();
  try {
    const { runId } = await context.params;
    const url = new URL(request.url);
    const workspaceIdParam = url.searchParams.get("workspaceId");

    const { session, workspaceId } = await resolveAuthorizedWorkspace(workspaceIdParam, "VIEWER", {
      requestHeaders: request.headers,
      requestId,
    });

    const run = await getAgentRunById({ runId, workspaceId, userId: session.userId });
    return jsonSuccess(run, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
