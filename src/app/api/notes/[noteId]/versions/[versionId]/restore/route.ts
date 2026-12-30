import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { restoreNoteVersion } from "@/domains/knowledge/service";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ noteId: string; versionId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const { noteId, versionId } = await context.params;
    const restored = await restoreNoteVersion(workspaceId, session.userId, noteId, versionId);
    return jsonSuccess(restored, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
