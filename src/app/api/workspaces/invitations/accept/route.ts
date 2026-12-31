import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin, requireSession } from "@/lib/auth/guard";
import { acceptInvitationSchema } from "@/domains/collaboration/schemas";
import { acceptWorkspaceInvitation } from "@/domains/collaboration/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const session = await requireSession(request.headers);
    const body = await request.json();
    const parsed = acceptInvitationSchema.parse(body);
    const result = await acceptWorkspaceInvitation({
      userId: session.userId,
      userEmail: session.email,
      token: parsed.token,
      requestId,
    });
    return jsonSuccess(result, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
