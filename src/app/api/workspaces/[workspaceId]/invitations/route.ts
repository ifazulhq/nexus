import { AppError, generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin, requireSession } from "@/lib/auth/guard";
import { apiRateLimiter } from "@/lib/security/rate-limit";
import { createInvitationSchema } from "@/domains/collaboration/schemas";
import {
  createWorkspaceInvitation,
  listWorkspaceInvitations,
} from "@/domains/collaboration/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const requestId = generateRequestId();
  try {
    const { workspaceId } = await context.params;
    const session = await requireSession(request.headers);
    const items = await listWorkspaceInvitations(session.userId, workspaceId, requestId);
    return jsonSuccess({ items }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ workspaceId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { workspaceId } = await context.params;
    const session = await requireSession(request.headers);
    const body = await request.json();
    const parsed = createInvitationSchema.parse(body);

    const rate = apiRateLimiter.check(`ws-invite:${session.userId}`, 20, 60_000);
    if (!rate.allowed) {
      throw new AppError("RATE_LIMITED", "Too many invitation requests. Pause briefly.", 429);
    }

    const res = await createWorkspaceInvitation({
      actorUserId: session.userId,
      workspaceId,
      email: parsed.email,
      role: parsed.role,
      expiresInDays: parsed.expiresInDays,
      requestId,
    });
    return jsonSuccess(res, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
