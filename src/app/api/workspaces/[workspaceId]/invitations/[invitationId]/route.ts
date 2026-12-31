import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin, requireSession } from "@/lib/auth/guard";
import { revokeWorkspaceInvitation } from "@/domains/collaboration/service";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ workspaceId: string; invitationId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { workspaceId, invitationId } = await context.params;
    const session = await requireSession(request.headers);
    const revoked = await revokeWorkspaceInvitation({
      actorUserId: session.userId,
      workspaceId,
      invitationId,
      requestId,
    });
    return jsonSuccess(revoked, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
