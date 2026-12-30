import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { updateSavingsGoalSchema } from "@/domains/finance/schemas";
import { deleteSavingsGoal, updateSavingsGoal } from "@/domains/finance/service";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ goalId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { goalId } = await context.params;
    const body = await request.json();
    const parsed = updateSavingsGoalSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const updated = await updateSavingsGoal(workspaceId, session.userId, goalId, parsed);
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ goalId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { goalId } = await context.params;
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    await deleteSavingsGoal(workspaceId, session.userId, goalId, requestId);
    return jsonSuccess({ deleted: true }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
