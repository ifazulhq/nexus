import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { requireSession } from "@/lib/auth/guard";
import { listWorkspaceMembers } from "@/domains/workspace/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const requestId = generateRequestId();
  try {
    const session = await requireSession(request.headers);
    const { workspaceId } = await context.params;
    const members = await listWorkspaceMembers(session.userId, workspaceId, requestId);
    return jsonSuccess(members, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
