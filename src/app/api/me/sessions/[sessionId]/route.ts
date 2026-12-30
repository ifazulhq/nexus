import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin, requireSession } from "@/lib/auth/guard";
import { revokeUserSession } from "@/domains/identity/service";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const session = await requireSession(request.headers);
    const { sessionId } = await context.params;
    await revokeUserSession(session.userId, sessionId, requestId);
    return jsonSuccess({ revoked: true, sessionId }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
