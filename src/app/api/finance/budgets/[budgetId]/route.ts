import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { updateBudgetSchema } from "@/domains/finance/schemas";
import { deleteBudget, updateBudget } from "@/domains/finance/service";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ budgetId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { budgetId } = await context.params;
    const body = await request.json();
    const parsed = updateBudgetSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const updated = await updateBudget(workspaceId, session.userId, budgetId, parsed);
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ budgetId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { budgetId } = await context.params;
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    await deleteBudget(workspaceId, session.userId, budgetId, requestId);
    return jsonSuccess({ deleted: true }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
