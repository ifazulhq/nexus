import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { createGoal, listGoals } from "@/domains/goals/service";
import { createGoalSchema, goalStatusSchema } from "@/domains/goals/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    const { workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const rawStatus = url.searchParams.get("status");
    const status = rawStatus ? goalStatusSchema.parse(rawStatus) : undefined;
    const goals = await listGoals(workspaceId, status);
    return jsonSuccess(goals, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const parsed = createGoalSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const goal = await createGoal(workspaceId, session.userId, parsed);
    return jsonSuccess(goal, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
