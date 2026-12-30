import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { listNoteVersions } from "@/domains/knowledge/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ noteId: string }> }) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    const { workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const { noteId } = await context.params;
    const versions = await listNoteVersions(workspaceId, noteId);
    return jsonSuccess(versions, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
