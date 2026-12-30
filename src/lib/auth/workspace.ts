import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import {
  requireSession,
  requireWorkspaceAccess,
  type AuthenticatedContext,
} from "@/lib/auth/guard";
import type { WorkspaceRoleValue } from "@/domains/workspace/schemas";

/**
 * Resolves either an explicitly requested workspaceId (checked strictly via membership & role)
 * or defaults to the authenticated user's PERSONAL workspace.
 */
export async function resolveAuthorizedWorkspace(
  workspaceId: string | null | undefined,
  minimumRole: WorkspaceRoleValue = "VIEWER",
  options?: { requestHeaders?: Headers; requestId?: string },
): Promise<{ session: AuthenticatedContext; workspaceId: string; role: WorkspaceRoleValue }> {
  if (workspaceId && workspaceId.trim().length > 0) {
    const { session, membership } = await requireWorkspaceAccess(
      workspaceId.trim(),
      minimumRole,
      options,
    );
    return { session, workspaceId: membership.workspace.id, role: membership.role };
  }

  const session = await requireSession(options?.requestHeaders);
  const personal = await db.workspace.findFirst({
    where: {
      ownerUserId: session.userId,
      type: "PERSONAL",
    },
    select: { id: true },
  });

  if (!personal) {
    throw new AppError("NOT_FOUND", "Personal workspace not found.", 404);
  }

  return { session, workspaceId: personal.id, role: "OWNER" };
}
