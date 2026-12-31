import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { db } from "@/lib/db";
import { getWorkspaceAnalytics } from "@/domains/analytics/service";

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
    const profile = await db.userProfile.findUnique({
      where: { userId: session.userId },
      select: { timezone: true },
    });
    const data = await getWorkspaceAnalytics({
      workspaceId,
      userId: session.userId,
      timezone: profile?.timezone ?? "UTC",
      windowRaw: url.searchParams.get("window"),
    });
    return jsonSuccess(data, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
