import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { createEvent, listCalendarOccurrences } from "@/domains/calendar/service";
import { createEventSchema } from "@/domains/calendar/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    const { workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const now = new Date();
    const from = url.searchParams.get("from")
      ? new Date(url.searchParams.get("from")!)
      : new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const to = url.searchParams.get("to")
      ? new Date(url.searchParams.get("to")!)
      : new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const payload = await listCalendarOccurrences({
      workspaceId,
      from,
      to,
      timezone: url.searchParams.get("timezone") ?? "UTC",
    });
    return jsonSuccess(payload.occurrences, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const parsed = createEventSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const event = await createEvent(workspaceId, session.userId, parsed);
    return jsonSuccess(event, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
