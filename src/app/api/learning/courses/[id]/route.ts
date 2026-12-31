import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { toggleCourseSchema } from "@/domains/learning/schemas";
import { toggleLearningCourse } from "@/domains/learning/service";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const parsed = toggleCourseSchema.parse(await request.json());
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    return jsonSuccess(
      await toggleLearningCourse(workspaceId, session.userId, id, parsed.completed),
      { requestId },
    );
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
