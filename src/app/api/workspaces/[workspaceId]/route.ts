import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin, requireWorkspaceAccess } from "@/lib/auth/guard";
import { updateWorkspace } from "@/domains/workspace/service";
import { updateWorkspaceSchema } from "@/domains/workspace/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const requestId = generateRequestId();
  try {
    const { workspaceId } = await context.params;
    const { membership } = await requireWorkspaceAccess(workspaceId, "VIEWER", {
      requestHeaders: request.headers,
      requestId,
    });
    return jsonSuccess(
      {
        ...membership.workspace,
        role: membership.role,
      },
      { requestId },
    );
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ workspaceId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { workspaceId } = await context.params;
    const { session } = await requireWorkspaceAccess(workspaceId, "ADMIN", {
      requestHeaders: request.headers,
      requestId,
    });
    const body = await request.json();
    const parsed = updateWorkspaceSchema.parse(body);
    const updated = await updateWorkspace(session.userId, workspaceId, parsed, requestId);
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
