import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { searchProductsExternal } from "@/domains/shopping/adapter";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    await resolveAuthorizedWorkspace(url.searchParams.get("workspaceId"), "VIEWER", {
      requestHeaders: request.headers,
      requestId,
    });
    const res = await searchProductsExternal(url.searchParams.get("q") ?? "");
    return jsonSuccess(res, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
