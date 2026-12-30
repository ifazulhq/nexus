import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { createReminder } from "@/domains/reminders/service";
import { createReminderSchema } from "@/domains/reminders/schemas";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { eventId } = await context.params;
    const body = await request.json();
    const parsed = createReminderSchema.parse({ ...body, eventId });
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const reminder = await createReminder(workspaceId, session.userId, parsed);
    return jsonSuccess(reminder, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
