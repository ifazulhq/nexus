import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { getAIUsageSummary } from "@/domains/intelligence/service";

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
    const usage = await getAIUsageSummary(session.userId, workspaceId);
    return jsonSuccess(usage, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
