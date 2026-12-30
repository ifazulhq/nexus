import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { addMilestone } from "@/domains/goals/service";
import { createMilestoneSchema } from "@/domains/goals/schemas";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ goalId: string }> }) {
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
    const parsed = createMilestoneSchema.parse(body);
    const milestone = await addMilestone(workspaceId, session.userId, goalId, parsed);
    return jsonSuccess(milestone, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
