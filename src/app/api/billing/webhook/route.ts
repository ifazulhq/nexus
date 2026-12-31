import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { processStripeWebhook } from "@/domains/billing/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    const rawBody = await request.text();
    const signatureHeader = request.headers.get("stripe-signature");
    return jsonSuccess(await processStripeWebhook({ rawBody, signatureHeader }), { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
