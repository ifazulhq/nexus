import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { getMe } from "@/domains/identity/service";
import { getWorkspaceAnalytics } from "@/domains/analytics/service";
import { AnalyticsClient } from "@/components/analytics/analytics-client";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  const session = await requirePageSession("/analytics");
  const [me, { workspaceId }] = await Promise.all([
    getMe(session.userId),
    resolveAuthorizedWorkspace(null, "VIEWER"),
  ]);
  const initialData = await getWorkspaceAnalytics({
    workspaceId,
    userId: session.userId,
    timezone: me.profile?.timezone ?? "UTC",
    windowRaw: "30d",
  });

  return <AnalyticsClient workspaceId={workspaceId} initialData={initialData} />;
}
