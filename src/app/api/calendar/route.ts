import { generateRequestId, handleRouteError, jsonSuccess, AppError } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { isValidIanaTimezone } from "@/domains/identity/schemas";
import { listCalendarOccurrences } from "@/domains/calendar/service";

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

    const fromParam = url.searchParams.get("from");
    const toParam = url.searchParams.get("to");
    const tzParam = url.searchParams.get("timezone") ?? "UTC";
    if (!isValidIanaTimezone(tzParam)) {
      throw new AppError("VALIDATION_ERROR", "Invalid timezone parameter.", 400);
    }

    const from = fromParam ? new Date(fromParam) : new Date();
    const to = toParam ? new Date(toParam) : new Date(from.getTime() + 7 * 24 * 60 * 60 * 1000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      throw new AppError("VALIDATION_ERROR", "Invalid 'from' or 'to' date parameter.", 400);
    }

    const payload = await listCalendarOccurrences({
      workspaceId,
      from,
      to,
      timezone: tzParam,
    });
    return jsonSuccess(payload, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
