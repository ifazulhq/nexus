import { AppError, generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { apiRateLimiter } from "@/lib/security/rate-limit";
import { connectIntegrationSchema } from "@/domains/integrations/schemas";
import { startOAuthConnection } from "@/domains/integrations/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ provider: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { provider } = await context.params;
    const body = await request.json();
    const parsed = connectIntegrationSchema.parse(body);

    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );

    const rate = apiRateLimiter.check(`int-connect:${session.userId}`, 15, 60_000);
    if (!rate.allowed) {
      throw new AppError("RATE_LIMITED", "Too many integration connect attempts.", 429);
    }

    const result = await startOAuthConnection({
      workspaceId,
      userId: session.userId,
      providerId: provider,
      requestId,
    });

    return jsonSuccess(result, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
