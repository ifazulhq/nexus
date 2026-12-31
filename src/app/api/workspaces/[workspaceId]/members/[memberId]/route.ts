import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin, requireSession } from "@/lib/auth/guard";
import { updateMemberRoleSchema } from "@/domains/collaboration/schemas";
import { removeWorkspaceMember, updateWorkspaceMemberRole } from "@/domains/collaboration/service";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ workspaceId: string; memberId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { workspaceId, memberId } = await context.params;
    const session = await requireSession(request.headers);
    const body = await request.json();
    const parsed = updateMemberRoleSchema.parse(body);

    const updated = await updateWorkspaceMemberRole({
      actorUserId: session.userId,
      workspaceId,
      memberId,
      role: parsed.role,
      requestId,
    });
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ workspaceId: string; memberId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { workspaceId, memberId } = await context.params;
    const session = await requireSession(request.headers);
    const result = await removeWorkspaceMember({
      actorUserId: session.userId,
      workspaceId,
      memberId,
      requestId,
    });
    return jsonSuccess(result, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
