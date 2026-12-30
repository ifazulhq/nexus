import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { bulkUpdateTasks } from "@/domains/tasks/service";
import { bulkTaskSchema } from "@/domains/tasks/schemas";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const parsed = bulkTaskSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const result = await bulkUpdateTasks(workspaceId, session.userId, parsed, requestId);
    return jsonSuccess(result, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
