import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { scheduleTaskAsTimeBlock } from "@/domains/calendar/service";
import { scheduleTaskSchema } from "@/domains/calendar/schemas";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ taskId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const parsed = scheduleTaskSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const { taskId } = await context.params;
    const event = await scheduleTaskAsTimeBlock(workspaceId, session.userId, taskId, parsed);
    return jsonSuccess(event, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
