import { z } from "zod";
import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { requireSession } from "@/lib/auth/guard";
import { deleteMemory, updateMemory } from "@/domains/memory/service";

export const dynamic = "force-dynamic";

const updateSchema = z.object({
  content: z.string().trim().min(1).max(1000).optional(),
  type: z.enum(["PROFILE", "CONTEXT", "EPISODIC"]).optional(),
  status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ memoryId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const session = await requireSession(request.headers);
    const { memoryId } = await context.params;
    const body = await request.json();
    const parsed = updateSchema.parse(body);
    const updated = await updateMemory({
      userId: session.userId,
      memoryId,
      content: parsed.content,
      type: parsed.type,
      status: parsed.status,
      requestId,
    });
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ memoryId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const session = await requireSession(request.headers);
    const { memoryId } = await context.params;
    const deleted = await deleteMemory(session.userId, memoryId, requestId);
    return jsonSuccess(deleted, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
