import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin, requireSession } from "@/lib/auth/guard";
import { updateNotificationState } from "@/domains/notifications/service";
import { updateNotificationSchema } from "@/domains/notifications/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ notificationId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const session = await requireSession(request.headers);
    const { notificationId } = await context.params;
    const body = await request.json();
    const parsed = updateNotificationSchema.parse(body);
    const updated = await updateNotificationState(session.userId, notificationId, parsed.action);
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
