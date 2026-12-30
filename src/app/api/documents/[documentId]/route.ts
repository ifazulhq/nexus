import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { updateDocumentSchema } from "@/domains/documents/schemas";
import {
  deleteDocument,
  getDocumentById,
  updateDocumentMetadata,
} from "@/domains/documents/service";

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
    const doc = await getDocumentById(workspaceId, session.userId, documentId);
    return jsonSuccess(doc, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ documentId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { documentId } = await context.params;
    const body = await request.json();
    const parsed = updateDocumentSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const updated = await updateDocumentMetadata(workspaceId, session.userId, documentId, parsed);
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ documentId: string }> },
) {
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
    const result = await deleteDocument(workspaceId, session.userId, documentId, requestId);
    return jsonSuccess(result, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
