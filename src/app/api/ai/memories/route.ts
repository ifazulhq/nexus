import { z } from "zod";
import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { createMemory, listMemories } from "@/domains/memory/service";

export const dynamic = "force-dynamic";

const createMemorySchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  type: z.enum(["PROFILE", "CONTEXT", "EPISODIC"]).default("CONTEXT"),
  content: z.string().trim().min(1).max(1000),
  sourceRef: z.string().trim().max(160).optional(),
});

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const statusRaw = url.searchParams.get("status");
    const typeRaw = url.searchParams.get("type");
    const items = await listMemories({
      userId: session.userId,
      workspaceId,
      status:
        statusRaw === "ACTIVE" || statusRaw === "ARCHIVED" || statusRaw === "DELETED"
          ? statusRaw
          : undefined,
      type:
        typeRaw === "PROFILE" || typeRaw === "CONTEXT" || typeRaw === "EPISODIC"
          ? typeRaw
          : undefined,
      q: url.searchParams.get("q") ?? undefined,
    });
    return jsonSuccess({ items }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const parsed = createMemorySchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const created = await createMemory({
      userId: session.userId,
      workspaceId,
      type: parsed.type,
      content: parsed.content,
      sourceRef: parsed.sourceRef,
      requestId,
    });
    return jsonSuccess(created, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
