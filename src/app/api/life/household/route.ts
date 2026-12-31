import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { getHouseholdSnapshot } from "@/domains/life/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    const { workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    return jsonSuccess(await getHouseholdSnapshot(workspaceId), { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
