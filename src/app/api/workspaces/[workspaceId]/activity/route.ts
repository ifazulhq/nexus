import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { requireSession } from "@/lib/auth/guard";
import { listSharedActivityFeed } from "@/domains/collaboration/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const requestId = generateRequestId();
  try {
    const { workspaceId } = await context.params;
    const url = new URL(request.url);
    const session = await requireSession(request.headers);
    const items = await listSharedActivityFeed(
      session.userId,
      workspaceId,
      url.searchParams.get("since") ?? undefined,
    );
    return jsonSuccess({ items }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
