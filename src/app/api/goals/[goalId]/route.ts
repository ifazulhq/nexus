import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { deleteGoal, getGoalById, updateGoal } from "@/domains/goals/service";
import { updateGoalSchema } from "@/domains/goals/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ goalId: string }> }) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    const { workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const { goalId } = await context.params;
    const goal = await getGoalById(workspaceId, goalId);
    return jsonSuccess(goal, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ goalId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const { goalId } = await context.params;
    const body = await request.json();
    const parsed = updateGoalSchema.parse(body);
    const goal = await updateGoal(workspaceId, session.userId, goalId, parsed);
    return jsonSuccess(goal, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ goalId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const { goalId } = await context.params;
    const result = await deleteGoal(workspaceId, session.userId, goalId, requestId);
    return jsonSuccess(result, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
