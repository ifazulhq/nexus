import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { db } from "@/lib/db";
import { getDashboardSnapshot } from "@/domains/dashboard/service";
import { deviceProfileSchema } from "@/domains/dashboard/widgets";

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
    const deviceParsed = deviceProfileSchema.safeParse(
      url.searchParams.get("deviceProfile") ?? "DESKTOP",
    );
    const profile = await db.userProfile.findUnique({
      where: { userId: session.userId },
      select: { timezone: true },
    });

    const snapshot = await getDashboardSnapshot({
      userId: session.userId,
      workspaceId,
      timezone: profile?.timezone ?? "UTC",
      deviceProfile: deviceParsed.success ? deviceParsed.data : "DESKTOP",
    });
    return jsonSuccess(snapshot, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
