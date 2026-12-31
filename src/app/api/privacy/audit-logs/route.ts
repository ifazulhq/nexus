import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { requireSession } from "@/lib/auth/guard";
import { listUserAuditLogs } from "@/domains/privacy/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const session = await requireSession(request.headers);
    const url = new URL(request.url);
    const limitNum = Number(url.searchParams.get("limit") ?? "50");
    const items = await listUserAuditLogs(
      session.userId,
      Number.isFinite(limitNum) ? limitNum : 50,
    );
    return jsonSuccess({ items }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
