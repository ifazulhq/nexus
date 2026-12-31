import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { createItineraryItemSchema } from "@/domains/life/schemas";
import { addItineraryItem } from "@/domains/life/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const parsed = createItineraryItemSchema.parse(await request.json());
    const { workspaceId } = await resolveAuthorizedWorkspace(parsed.workspaceId, "MEMBER", {
      requestHeaders: request.headers,
      requestId,
    });
    return jsonSuccess(await addItineraryItem(workspaceId, id, parsed), { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
