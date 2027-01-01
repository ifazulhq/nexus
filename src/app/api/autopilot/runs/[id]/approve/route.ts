import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { approveStepSchema } from "@/domains/autopilot/schemas";
import { approveAutopilotStep } from "@/domains/autopilot/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const parsed = approveStepSchema.parse(await request.json());
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    return jsonSuccess(await approveAutopilotStep(workspaceId, session.userId, id, parsed), {
      requestId,
    });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
