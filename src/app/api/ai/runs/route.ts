import { AppError, generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { apiRateLimiter } from "@/lib/security/rate-limit";
import { agentRunStatusSchema, createAgentRunSchema } from "@/domains/agent-execution/schemas";
import { createAndPlanAgentRun, listAgentRuns } from "@/domains/agent-execution/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    const workspaceIdParam = url.searchParams.get("workspaceId");
    const statusParam = url.searchParams.get("status");
    const status = statusParam ? agentRunStatusSchema.parse(statusParam) : undefined;

    const { session, workspaceId } = await resolveAuthorizedWorkspace(workspaceIdParam, "VIEWER", {
      requestHeaders: request.headers,
      requestId,
    });

    const items = await listAgentRuns({ workspaceId, userId: session.userId, status });
    return jsonSuccess({ items }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const parsed = createAgentRunSchema.parse(body);

    const { session, workspaceId, role } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );

    const rate = apiRateLimiter.check(`ai-agent:${session.userId}`, 20, 60_000);
    if (!rate.allowed) {
      throw new AppError("RATE_LIMITED", "Too many agent run requests. Please pause briefly.", 429);
    }

    const run = await createAndPlanAgentRun({
      workspaceId,
      userId: session.userId,
      role,
      requestText: parsed.requestText,
      conversationId: parsed.conversationId,
      autoExecuteLowRisk: parsed.autoExecuteLowRisk,
      preferredProvider: parsed.preferredProvider,
      explicitToolAction: parsed.explicitToolAction,
      requestId,
    });

    return jsonSuccess(run, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
