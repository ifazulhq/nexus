import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { reprocessDocument } from "@/domains/documents/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ documentId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { documentId } = await context.params;
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const doc = await reprocessDocument(workspaceId, session.userId, documentId);
    return jsonSuccess(doc, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
