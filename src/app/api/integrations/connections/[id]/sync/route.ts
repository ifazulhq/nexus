import { AppError, generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { apiRateLimiter } from "@/lib/security/rate-limit";
import { integrationActionSchema } from "@/domains/integrations/schemas";
import { syncIntegrationConnection } from "@/domains/integrations/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const raw = await request.json().catch(() => ({}));
    const parsed = integrationActionSchema.parse(raw);

    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );

    const rate = apiRateLimiter.check(`int-sync:${session.userId}`, 20, 60_000);
    if (!rate.allowed) {
      throw new AppError("RATE_LIMITED", "Too many sync requests. Please wait briefly.", 429);
    }

    const result = await syncIntegrationConnection({
      workspaceId,
      userId: session.userId,
      connectionId: id,
      requestId,
    });

    return jsonSuccess(result, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
