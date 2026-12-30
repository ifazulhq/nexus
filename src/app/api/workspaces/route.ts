import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin, requireSession } from "@/lib/auth/guard";
import { createWorkspace, listUserWorkspaces } from "@/domains/workspace/service";
import { createWorkspaceSchema } from "@/domains/workspace/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const session = await requireSession(request.headers);
    const workspaces = await listUserWorkspaces(session.userId);
    return jsonSuccess(workspaces, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const session = await requireSession(request.headers);
    const body = await request.json();
    const parsed = createWorkspaceSchema.parse(body);
    const workspace = await createWorkspace(session.userId, parsed, requestId);
    return jsonSuccess(workspace, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
