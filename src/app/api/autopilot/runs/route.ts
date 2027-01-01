import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { createAutopilotRunSchema } from "@/domains/autopilot/schemas";
import { createAutopilotRun } from "@/domains/autopilot/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const parsed = createAutopilotRunSchema.parse(await request.json());
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    return jsonSuccess(await createAutopilotRun(workspaceId, session.userId, parsed), {
      status: 201,
      requestId,
    });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
