import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { createShoppingItemSchema } from "@/domains/shopping/schemas";
import { addShoppingListItem } from "@/domains/shopping/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const parsed = createShoppingItemSchema.parse(await request.json());
    const { workspaceId } = await resolveAuthorizedWorkspace(parsed.workspaceId, "MEMBER", {
      requestHeaders: request.headers,
      requestId,
    });
    const item = await addShoppingListItem(workspaceId, id, parsed);
    return jsonSuccess(item, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
