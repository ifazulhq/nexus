import { z } from "zod";
import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { obligationStatusSchema } from "@/domains/life/schemas";
import { updateObligationStatus } from "@/domains/life/service";

export const dynamic = "force-dynamic";

const schema = z
  .object({ workspaceId: z.string().trim().min(1).optional(), status: obligationStatusSchema })
  .strict();

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const parsed = schema.parse(await request.json());
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    return jsonSuccess(
      await updateObligationStatus(workspaceId, session.userId, id, parsed.status),
      {
        requestId,
      },
    );
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
