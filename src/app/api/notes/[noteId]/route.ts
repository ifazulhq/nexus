import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { deleteNote, getNoteById, updateNote } from "@/domains/knowledge/service";
import { updateNoteSchema } from "@/domains/knowledge/schemas";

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
    const note = await getNoteById(workspaceId, noteId);
    return jsonSuccess(note, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ noteId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const { noteId } = await context.params;
    const body = await request.json();
    const parsed = updateNoteSchema.parse(body);
    const note = await updateNote(workspaceId, session.userId, noteId, parsed);
    return jsonSuccess(note, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ noteId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const { noteId } = await context.params;
    const result = await deleteNote(workspaceId, session.userId, noteId, requestId);
    return jsonSuccess(result, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
