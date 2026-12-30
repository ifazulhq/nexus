import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin, requireSession } from "@/lib/auth/guard";
import { getMe, updateMe } from "@/domains/identity/service";
import { updateProfileSchema } from "@/domains/identity/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const session = await requireSession(request.headers);
    const user = await getMe(session.userId);
    return jsonSuccess(user, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function PATCH(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const session = await requireSession(request.headers);
    const body = await request.json();
    const parsed = updateProfileSchema.parse(body);
    const profile = await updateMe(session.userId, parsed, requestId);
    return jsonSuccess(profile, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
