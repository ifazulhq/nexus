import { z } from "zod";
import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin, requireSession } from "@/lib/auth/guard";
import { createCheckoutIntent } from "@/domains/billing/service";

export const dynamic = "force-dynamic";

const schema = z.object({ plan: z.enum(["FREE", "PRO"]) }).strict();

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const session = await requireSession(request.headers);
    const parsed = schema.parse(await request.json());
    return jsonSuccess(await createCheckoutIntent(session.userId, parsed.plan), { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
