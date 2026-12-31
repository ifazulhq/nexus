import { requirePageSession } from "@/lib/auth/guard";
import { getMe, listUserSessions } from "@/domains/identity/service";
import { DATE_FORMATS } from "@/domains/identity/schemas";
import { listUserAuditLogs, listUserConsents } from "@/domains/privacy/service";
import { SettingsClient } from "@/components/settings/settings-client";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await requirePageSession("/settings");
  const [me, sessions, consents, auditLogs] = await Promise.all([
    getMe(session.userId),
    listUserSessions(session.userId, session.sessionId),
    listUserConsents(session.userId),
    listUserAuditLogs(session.userId, 30),
  ]);

  const rawDateFmt = me.profile?.dateFormat ?? "yyyy-MM-dd";
  const initialDateFormat = (DATE_FORMATS as readonly string[]).includes(rawDateFmt)
    ? (rawDateFmt as (typeof DATE_FORMATS)[number])
    : "yyyy-MM-dd";

  return (
    <SettingsClient
      email={me.email}
      initialDisplayName={me.profile?.displayName ?? me.name}
      initialLocale={me.profile?.locale ?? "en-US"}
      initialTimezone={me.profile?.timezone ?? "UTC"}
      initialDateFormat={initialDateFormat}
      initialTimeFormat={me.profile?.timeFormat ?? "HOUR_24"}
      initialWeekStart={me.profile?.weekStart ?? "MONDAY"}
      initialSessions={sessions.map((s) => ({
        id: s.id,
        createdAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        ipAddress: s.ipAddress,
        userAgent: s.userAgent,
        isCurrent: s.isCurrent,
      }))}
      initialConsents={consents}
      initialAuditLogs={auditLogs}
    />
  );
}
