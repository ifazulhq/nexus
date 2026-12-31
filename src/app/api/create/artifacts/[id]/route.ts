import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { updateArtifactSchema } from "@/domains/create/schemas";
import { deleteArtifact, getArtifactById, updateArtifact } from "@/domains/create/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    const { id } = await context.params;
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const artifact = await getArtifactById(workspaceId, session.userId, id);
    return jsonSuccess(artifact, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateArtifactSchema.parse(body);

    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );

    const updated = await updateArtifact({
      workspaceId,
      ownerUserId: session.userId,
      id,
      title: parsed.title,
      content: parsed.content,
      status: parsed.status,
      reviewNote: parsed.reviewNote,
      changeSummary: parsed.changeSummary,
      requestId,
    });
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const res = await deleteArtifact({
      workspaceId,
      ownerUserId: session.userId,
      id,
      requestId,
    });
    return jsonSuccess(res, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
