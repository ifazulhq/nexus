import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { disconnectIntegration } from "@/domains/integrations/service";

export const dynamic = "force-dynamic";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );

    const disconnected = await disconnectIntegration({
      workspaceId,
      userId: session.userId,
      connectionId: id,
      requestId,
    });

    return jsonSuccess(disconnected, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
