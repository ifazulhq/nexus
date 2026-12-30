import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { requireSession } from "@/lib/auth/guard";
import { exportIdentityData } from "@/domains/identity/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const session = await requireSession(request.headers);
    const exported = await exportIdentityData(session.userId, requestId);
    return jsonSuccess(exported, {
      requestId,
      headers: {
        "cache-control": "no-store",
        "content-disposition": `attachment; filename="nexus-account-export-${new Date().toISOString().slice(0, 10)}.json"`,
      },
    });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
