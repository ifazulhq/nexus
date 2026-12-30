import { requirePageSession } from "@/lib/auth/guard";
import { getNotificationPreferences, listNotifications } from "@/domains/notifications/service";
import { NotificationsClient } from "@/components/notifications/notifications-client";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const session = await requirePageSession("/notifications");
  const [data, preferences] = await Promise.all([
    listNotifications({ userId: session.userId }),
    getNotificationPreferences(session.userId),
  ]);

  return (
    <NotificationsClient
      initialItems={data.items}
      initialUnreadCount={data.unreadCount}
      initialPreferences={preferences}
    />
  );
}
