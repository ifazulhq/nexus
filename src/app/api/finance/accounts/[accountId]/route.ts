import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { updateAccountSchema } from "@/domains/finance/schemas";
import { deleteAccount, updateAccount } from "@/domains/finance/service";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ accountId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { accountId } = await context.params;
    const body = await request.json();
    const parsed = updateAccountSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const updated = await updateAccount(workspaceId, session.userId, accountId, parsed);
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ accountId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { accountId } = await context.params;
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    await deleteAccount(workspaceId, session.userId, accountId, requestId);
    return jsonSuccess({ deleted: true }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
