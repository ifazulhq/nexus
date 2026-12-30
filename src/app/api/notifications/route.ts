import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { requireSession } from "@/lib/auth/guard";
import { listNotifications } from "@/domains/notifications/service";
import { notificationCategorySchema } from "@/domains/notifications/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const session = await requireSession(request.headers);
    const url = new URL(request.url);
    const rawCat = url.searchParams.get("category");
    const category = rawCat ? notificationCategorySchema.parse(rawCat) : undefined;
    const unreadOnly = url.searchParams.get("unreadOnly") === "true";

    const result = await listNotifications({
      userId: session.userId,
      category,
      unreadOnly,
    });
    return jsonSuccess(result, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
