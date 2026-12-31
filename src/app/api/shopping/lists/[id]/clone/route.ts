import { z } from "zod";
import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { cloneTemplateToList } from "@/domains/shopping/service";

export const dynamic = "force-dynamic";

const cloneSchema = z.object({ workspaceId: z.string().trim().min(1).optional() }).strict();

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const parsed = cloneSchema.parse(await request.json().catch(() => ({})));
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const list = await cloneTemplateToList(workspaceId, session.userId, id);
    return jsonSuccess(list, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
