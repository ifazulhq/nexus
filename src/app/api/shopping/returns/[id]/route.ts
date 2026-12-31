import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { updateReturnReminderSchema } from "@/domains/shopping/schemas";
import { updateReturnReminderStatus } from "@/domains/shopping/service";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const parsed = updateReturnReminderSchema.parse(await request.json());
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const updated = await updateReturnReminderStatus(
      workspaceId,
      session.userId,
      id,
      parsed.status,
    );
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
