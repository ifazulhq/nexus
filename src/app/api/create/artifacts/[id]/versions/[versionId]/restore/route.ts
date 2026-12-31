import { z } from "zod";
import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { restoreArtifactVersion } from "@/domains/create/service";

export const dynamic = "force-dynamic";

const restoreSchema = z.object({ workspaceId: z.string().trim().min(1).optional() }).strict();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; versionId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id, versionId } = await context.params;
    const raw = await request.json().catch(() => ({}));
    const parsed = restoreSchema.parse(raw);

    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );

    const updated = await restoreArtifactVersion({
      workspaceId,
      ownerUserId: session.userId,
      artifactId: id,
      versionId,
      requestId,
    });
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
