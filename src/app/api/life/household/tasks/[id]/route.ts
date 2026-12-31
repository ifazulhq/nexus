import { z } from "zod";
import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { toggleHouseholdTask } from "@/domains/life/service";

export const dynamic = "force-dynamic";

const schema = z
  .object({ workspaceId: z.string().trim().min(1).optional(), completed: z.boolean() })
  .strict();

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const parsed = schema.parse(await request.json());
    const { workspaceId } = await resolveAuthorizedWorkspace(parsed.workspaceId, "MEMBER", {
      requestHeaders: request.headers,
      requestId,
    });
    return jsonSuccess(await toggleHouseholdTask(workspaceId, id, parsed.completed), { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
