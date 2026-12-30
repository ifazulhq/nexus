import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { createSignedDownloadUrl } from "@/domains/documents/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ documentId: string }> }) {
  const requestId = generateRequestId();
  try {
    const { documentId } = await context.params;
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const disposition = url.searchParams.get("disposition") === "inline" ? "inline" : "attachment";
    const result = await createSignedDownloadUrl(
      workspaceId,
      session.userId,
      documentId,
      disposition,
    );
    return jsonSuccess(result, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
