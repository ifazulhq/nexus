import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { updateSubscriptionSchema } from "@/domains/finance/schemas";
import { deleteSubscription, updateSubscription } from "@/domains/finance/service";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ subscriptionId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { subscriptionId } = await context.params;
    const body = await request.json();
    const parsed = updateSubscriptionSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const updated = await updateSubscription(
      workspaceId,
      session.userId,
      subscriptionId,
      parsed,
      requestId,
    );
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ subscriptionId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { subscriptionId } = await context.params;
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    await deleteSubscription(workspaceId, session.userId, subscriptionId, requestId);
    return jsonSuccess({ deleted: true }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
