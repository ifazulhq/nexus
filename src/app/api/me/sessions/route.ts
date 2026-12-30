import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { requireSession } from "@/lib/auth/guard";
import { listUserSessions } from "@/domains/identity/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const session = await requireSession(request.headers);
    const sessions = await listUserSessions(session.userId, session.sessionId);
    return jsonSuccess(sessions, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
