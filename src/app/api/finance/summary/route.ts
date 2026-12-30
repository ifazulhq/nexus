import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { getFinanceSummary } from "@/domains/finance/service";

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
    const month = url.searchParams.get("month") ?? undefined;
    const summary = await getFinanceSummary({
      workspaceId,
      ownerUserId: session.userId,
      month,
    });
    return jsonSuccess(summary, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
