import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { deleteFolder, updateFolder } from "@/domains/knowledge/service";
import { updateFolderSchema } from "@/domains/knowledge/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ folderId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const url = new URL(request.url);
    const { workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const { folderId } = await context.params;
    const body = await request.json();
    const parsed = updateFolderSchema.parse(body);
    const updated = await updateFolder(workspaceId, folderId, parsed);
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ folderId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const url = new URL(request.url);
    const { workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const { folderId } = await context.params;
    const result = await deleteFolder(workspaceId, folderId);
    return jsonSuccess(result, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
