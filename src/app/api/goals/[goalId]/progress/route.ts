import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { getGoalById } from "@/domains/goals/service";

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
    return jsonSuccess(goal.progress, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
