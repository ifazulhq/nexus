import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { resetDashboardLayout, saveDashboardLayout } from "@/domains/dashboard/service";
import { deviceProfileSchema, saveDashboardLayoutSchema } from "@/domains/dashboard/widgets";

export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const parsed = saveDashboardLayoutSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const saved = await saveDashboardLayout(
      session.userId,
      workspaceId,
      parsed.deviceProfile,
      parsed.widgets,
    );
    return jsonSuccess({ deviceProfile: parsed.deviceProfile, widgets: saved }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function DELETE(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const deviceParsed = deviceProfileSchema.safeParse(
      url.searchParams.get("deviceProfile") ?? "DESKTOP",
    );
    const deviceProfile = deviceParsed.success ? deviceParsed.data : "DESKTOP";
    const reset = await resetDashboardLayout(session.userId, workspaceId, deviceProfile);
    return jsonSuccess({ deviceProfile, widgets: reset }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
