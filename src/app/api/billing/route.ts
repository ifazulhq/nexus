import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { requireSession } from "@/lib/auth/guard";
import { getBillingSnapshot } from "@/domains/billing/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const session = await requireSession(request.headers);
    return jsonSuccess(await getBillingSnapshot(session.userId), { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
