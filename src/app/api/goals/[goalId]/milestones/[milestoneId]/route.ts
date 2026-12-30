import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { deleteMilestone, updateMilestone } from "@/domains/goals/service";
import { updateMilestoneSchema } from "@/domains/goals/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ goalId: string; milestoneId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const url = new URL(request.url);
    const { workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const { goalId, milestoneId } = await context.params;
    const body = await request.json();
    const parsed = updateMilestoneSchema.parse(body);
    const updated = await updateMilestone(workspaceId, goalId, milestoneId, parsed);
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ goalId: string; milestoneId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const url = new URL(request.url);
    const { workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const { goalId, milestoneId } = await context.params;
    const result = await deleteMilestone(workspaceId, goalId, milestoneId);
    return jsonSuccess(result, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
