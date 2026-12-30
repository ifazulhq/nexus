import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { deleteReminder, updateReminder } from "@/domains/reminders/service";
import { updateReminderSchema } from "@/domains/reminders/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ reminderId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const { reminderId } = await context.params;
    const body = await request.json();
    const parsed = updateReminderSchema.parse(body);
    const updated = await updateReminder(workspaceId, session.userId, reminderId, parsed);
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ reminderId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const { reminderId } = await context.params;
    const result = await deleteReminder(workspaceId, session.userId, reminderId);
    return jsonSuccess(result, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
