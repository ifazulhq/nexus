import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { insightActionSchema } from "@/domains/create/schemas";
import { updateInsightStatus } from "@/domains/create/insights";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = insightActionSchema.parse(body);

    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const updated = await updateInsightStatus({
      workspaceId,
      userId: session.userId,
      insightId: id,
      action: parsed.action,
      snoozeHours: parsed.snoozeHours,
    });
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
