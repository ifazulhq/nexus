import { z } from "zod";
import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { cancelWorkflowRun } from "@/domains/workflows/service";

export const dynamic = "force-dynamic";

const cancelSchema = z.object({ workspaceId: z.string().trim().min(1).optional() }).strict();

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const raw = await request.json().catch(() => ({}));
    const parsed = cancelSchema.parse(raw);

    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );

    const run = await cancelWorkflowRun({
      workflowRunId: id,
      workspaceId,
      userId: session.userId,
      requestId,
    });
    return jsonSuccess(run, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
