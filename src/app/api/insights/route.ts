import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { listProactiveInsights } from "@/domains/create/insights";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const items = await listProactiveInsights(workspaceId, session.userId);
    return jsonSuccess({ items }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
