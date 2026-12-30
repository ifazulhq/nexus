import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { listTasks } from "@/domains/tasks/service";
import { listGoals } from "@/domains/goals/service";
import { db } from "@/lib/db";
import { TasksClient } from "@/components/tasks/tasks-client";

export const dynamic = "force-dynamic";

export default async function TasksPage() {
  const session = await requirePageSession("/tasks");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");
  const profile = await db.userProfile.findUnique({
    where: { userId: session.userId },
    select: { timezone: true },
  });
  const timezone = profile?.timezone ?? "UTC";

  const [taskResult, goals] = await Promise.all([
    listTasks({ workspaceId, view: "all", timezone, limit: 100 }),
    listGoals(workspaceId),
  ]);

  return (
    <TasksClient
      workspaceId={workspaceId}
      timezone={timezone}
      initialTasks={taskResult.items}
      goals={goals
        .filter((g) => g.status !== "ARCHIVED")
        .map((g) => ({ id: g.id, title: g.title }))}
    />
  );
}
