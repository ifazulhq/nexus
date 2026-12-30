import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { listHabits } from "@/domains/habits/service";
import { db } from "@/lib/db";
import { HabitsClient } from "@/components/habits/habits-client";

export const dynamic = "force-dynamic";

export default async function HabitsPage() {
  const session = await requirePageSession("/habits");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");
  const profile = await db.userProfile.findUnique({
    where: { userId: session.userId },
    select: { timezone: true },
  });
  const timezone = profile?.timezone ?? "UTC";
  const result = await listHabits({ workspaceId, timezone });

  return (
    <HabitsClient
      workspaceId={workspaceId}
      timezone={timezone}
      todayLocalDate={result.todayLocalDate}
      initialHabits={result.items}
    />
  );
}
