import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { updateShoppingItemSchema } from "@/domains/shopping/schemas";
import { updateShoppingListItem } from "@/domains/shopping/service";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ itemId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { itemId } = await context.params;
    const parsed = updateShoppingItemSchema.parse(await request.json());
    const { workspaceId } = await resolveAuthorizedWorkspace(parsed.workspaceId, "MEMBER", {
      requestHeaders: request.headers,
      requestId,
    });
    const updated = await updateShoppingListItem(workspaceId, itemId, parsed);
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
