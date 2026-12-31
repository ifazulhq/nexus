import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { listPublicToolCatalog } from "@/domains/agent-execution/tools";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    await resolveAuthorizedWorkspace(url.searchParams.get("workspaceId"), "VIEWER", {
      requestHeaders: request.headers,
      requestId,
    });
    return jsonSuccess({ items: listPublicToolCatalog() }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
