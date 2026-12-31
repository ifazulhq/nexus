import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { createGroceryItemSchema } from "@/domains/life/schemas";
import { createGroceryItem } from "@/domains/life/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const parsed = createGroceryItemSchema.parse(await request.json());
    const { workspaceId } = await resolveAuthorizedWorkspace(parsed.workspaceId, "MEMBER", {
      requestHeaders: request.headers,
      requestId,
    });
    return jsonSuccess(await createGroceryItem(workspaceId, parsed.name, parsed.quantity), {
      status: 201,
      requestId,
    });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
