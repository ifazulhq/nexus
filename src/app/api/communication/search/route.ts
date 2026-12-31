import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { searchAuthorizedInbox } from "@/domains/communication/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    const q = url.searchParams.get("q") ?? "";
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    return jsonSuccess(await searchAuthorizedInbox(workspaceId, session.userId, q), { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
