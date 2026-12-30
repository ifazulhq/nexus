import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { deleteHabit, updateHabit } from "@/domains/habits/service";
import { updateHabitSchema } from "@/domains/habits/schemas";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ habitId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const profile = await db.userProfile.findUnique({
      where: { userId: session.userId },
      select: { timezone: true },
    });
    const { habitId } = await context.params;
    const body = await request.json();
    const parsed = updateHabitSchema.parse(body);
    const habit = await updateHabit(workspaceId, habitId, parsed, profile?.timezone ?? "UTC");
    return jsonSuccess(habit, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ habitId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const { habitId } = await context.params;
    const result = await deleteHabit(workspaceId, session.userId, habitId, requestId);
    return jsonSuccess(result, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
