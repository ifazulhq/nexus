import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { createNote, listNotes } from "@/domains/knowledge/service";
import { createNoteSchema } from "@/domains/knowledge/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    const { workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const rawFolder = url.searchParams.get("folderId");
    const folderId = rawFolder === null ? undefined : rawFolder === "root" ? null : rawFolder;

    const notes = await listNotes({
      workspaceId,
      folderId,
      tag: url.searchParams.get("tag") ?? undefined,
      q: url.searchParams.get("q") ?? undefined,
      pinnedOnly: url.searchParams.get("pinnedOnly") === "true",
      archived: url.searchParams.get("archived") === "true",
    });
    return jsonSuccess(notes, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const parsed = createNoteSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const note = await createNote(workspaceId, session.userId, parsed);
    return jsonSuccess(note, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
