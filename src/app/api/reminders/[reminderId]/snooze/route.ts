import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { snoozeReminder } from "@/domains/reminders/service";
import { snoozeReminderSchema } from "@/domains/reminders/schemas";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ reminderId: string }> }) {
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
    const body = await request.json().catch(() => ({}));
    const parsed = snoozeReminderSchema.parse(body);
    const updated = await snoozeReminder(workspaceId, session.userId, reminderId, parsed);
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
