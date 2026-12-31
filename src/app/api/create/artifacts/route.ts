import { AppError, generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { apiRateLimiter } from "@/lib/security/rate-limit";
import { createArtifactSchema } from "@/domains/create/schemas";
import { createArtifact, listArtifacts } from "@/domains/create/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const items = await listArtifacts(workspaceId, session.userId);
    return jsonSuccess({ items }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const parsed = createArtifactSchema.parse(body);

    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );

    const rate = apiRateLimiter.check(`create-art:${session.userId}`, 25, 60_000);
    if (!rate.allowed) {
      throw new AppError("RATE_LIMITED", "Too many create requests. Pause briefly.", 429);
    }

    const artifact = await createArtifact({
      workspaceId,
      ownerUserId: session.userId,
      title: parsed.title,
      category: parsed.category,
      brief: parsed.brief,
      content: parsed.content,
      useAiDraft: parsed.useAiDraft,
      preferredProvider: parsed.preferredProvider,
      requestId,
    });
    return jsonSuccess(artifact, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
