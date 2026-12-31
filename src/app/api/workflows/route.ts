import { AppError, generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { apiRateLimiter } from "@/lib/security/rate-limit";
import { createWorkflowSchema } from "@/domains/workflows/schemas";
import { createWorkflow, listWorkflows } from "@/domains/workflows/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const items = await listWorkflows(workspaceId, session.userId);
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
    const parsed = createWorkflowSchema.parse(body);

    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );

    const rate = apiRateLimiter.check(`wf-create:${session.userId}`, 20, 60_000);
    if (!rate.allowed) {
      throw new AppError("RATE_LIMITED", "Too many workflow creation requests.", 429);
    }

    const wf = await createWorkflow(workspaceId, session.userId, parsed, requestId);
    return jsonSuccess(wf, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
