import {
  generateRequestId,
  handleRouteError,
  jsonPaginated,
  jsonSuccess,
} from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { createTask, listTasks } from "@/domains/tasks/service";
import {
  createTaskSchema,
  taskPrioritySchema,
  taskStatusSchema,
  taskViewSchema,
} from "@/domains/tasks/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    const { workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );

    const viewParsed = taskViewSchema.safeParse(url.searchParams.get("view") ?? "all");
    const statusParsed = url.searchParams.get("status")
      ? taskStatusSchema.parse(url.searchParams.get("status"))
      : undefined;
    const priorityParsed = url.searchParams.get("priority")
      ? taskPrioritySchema.parse(url.searchParams.get("priority"))
      : undefined;
    const limitParam = Number(url.searchParams.get("limit") ?? "50");

    const result = await listTasks({
      workspaceId,
      view: viewParsed.success ? viewParsed.data : "all",
      status: statusParsed,
      priority: priorityParsed,
      goalId: url.searchParams.get("goalId") ?? undefined,
      tag: url.searchParams.get("tag") ?? undefined,
      q: url.searchParams.get("q") ?? undefined,
      timezone: url.searchParams.get("timezone") ?? "UTC",
      cursor: url.searchParams.get("cursor") ?? undefined,
      limit: Number.isFinite(limitParam) ? limitParam : 50,
    });

    return jsonPaginated(
      result.items,
      { nextCursor: result.nextCursor, hasMore: result.hasMore },
      { requestId },
    );
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const parsed = createTaskSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const task = await createTask(workspaceId, session.userId, parsed, requestId);
    return jsonSuccess(task, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
