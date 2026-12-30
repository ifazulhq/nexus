import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { listCalendarOccurrences } from "@/domains/calendar/service";
import { listReminders } from "@/domains/reminders/service";
import { db } from "@/lib/db";
import { ScheduleClient } from "@/components/calendar/schedule-client";

export const dynamic = "force-dynamic";

export default async function SchedulePage() {
  const session = await requirePageSession("/schedule");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");
  const profile = await db.userProfile.findUnique({
    where: { userId: session.userId },
    select: { timezone: true },
  });
  const timezone = profile?.timezone ?? "UTC";

  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dow = (start.getUTCDay() + 6) % 7;
  start.setUTCDate(start.getUTCDate() - dow);
  const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);

  const [calendar, reminders] = await Promise.all([
    listCalendarOccurrences({ workspaceId, from: start, to: end, timezone }),
    listReminders({ workspaceId, userId: session.userId }),
  ]);

  return (
    <ScheduleClient
      workspaceId={workspaceId}
      timezone={timezone}
      initialOccurrences={calendar.occurrences}
      initialReminders={reminders}
      initialFromIso={start.toISOString()}
    />
  );
}
