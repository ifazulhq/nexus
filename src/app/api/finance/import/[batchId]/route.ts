import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { rollbackImportBatch } from "@/domains/finance/service";

export const dynamic = "force-dynamic";

export async function DELETE(request: Request, context: { params: Promise<{ batchId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { batchId } = await context.params;
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const result = await rollbackImportBatch(workspaceId, session.userId, batchId, requestId);
    return jsonSuccess(result, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
