import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { createReminder, listReminders } from "@/domains/reminders/service";
import { createReminderSchema, reminderStatusSchema } from "@/domains/reminders/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const rawStatus = url.searchParams.get("status");
    const status = rawStatus ? reminderStatusSchema.parse(rawStatus) : undefined;
    const items = await listReminders({ workspaceId, userId: session.userId, status });
    return jsonSuccess(items, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const parsed = createReminderSchema.parse(body);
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
