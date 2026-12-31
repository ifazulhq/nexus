import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { requireSession } from "@/lib/auth/guard";
import { assertOpsAdmin, getOpsAdminSnapshot } from "@/domains/admin/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const session = await requireSession(request.headers);
    assertOpsAdmin(session.email);
    return jsonSuccess(await getOpsAdminSnapshot(), { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
