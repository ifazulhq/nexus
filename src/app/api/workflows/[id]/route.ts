import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { updateWorkflowSchema } from "@/domains/workflows/schemas";
import { deleteWorkflow, getWorkflowById, updateWorkflow } from "@/domains/workflows/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    const { id } = await context.params;
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const wf = await getWorkflowById(workspaceId, session.userId, id);
    return jsonSuccess(wf, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateWorkflowSchema.parse(body);

    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );

    const wf = await updateWorkflow(workspaceId, session.userId, id, parsed, requestId);
    return jsonSuccess(wf, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const res = await deleteWorkflow(workspaceId, session.userId, id, requestId);
    return jsonSuccess(res, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
