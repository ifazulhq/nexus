import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin, requireSession } from "@/lib/auth/guard";
import { completeOnboarding } from "@/domains/identity/service";
import { completeOnboardingSchema } from "@/domains/identity/schemas";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const session = await requireSession(request.headers);
    const body = await request.json();
    const parsed = completeOnboardingSchema.parse(body);
    const profile = await completeOnboarding(session.userId, parsed, requestId);
    return jsonSuccess(profile, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
