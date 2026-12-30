import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin, requireSession } from "@/lib/auth/guard";
import {
  getNotificationPreferences,
  upsertNotificationPreference,
} from "@/domains/notifications/service";
import { updateNotificationPreferenceSchema } from "@/domains/notifications/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const session = await requireSession(request.headers);
    const prefs = await getNotificationPreferences(session.userId);
    return jsonSuccess(prefs, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function PUT(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const session = await requireSession(request.headers);
    const body = await request.json();
    const parsed = updateNotificationPreferenceSchema.parse(body);
    const updated = await upsertNotificationPreference(session.userId, parsed);
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
