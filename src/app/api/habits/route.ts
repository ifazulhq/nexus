import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { createHabit, listHabits } from "@/domains/habits/service";
import { createHabitSchema } from "@/domains/habits/schemas";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const profile = await db.userProfile.findUnique({
      where: { userId: session.userId },
      select: { timezone: true },
    });
    const includeArchived = url.searchParams.get("includeArchived") === "true";
    const result = await listHabits({
      workspaceId,
      timezone: profile?.timezone ?? "UTC",
      includeArchived,
    });
    return jsonSuccess(result, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const parsed = createHabitSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const profile = await db.userProfile.findUnique({
      where: { userId: session.userId },
      select: { timezone: true },
    });
    const habit = await createHabit(
      workspaceId,
      session.userId,
      parsed,
      profile?.timezone ?? "UTC",
    );
    return jsonSuccess(habit, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
