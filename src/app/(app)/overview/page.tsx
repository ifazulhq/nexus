import { requirePageSession } from "@/lib/auth/guard";
import { getMe } from "@/domains/identity/service";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { getDashboardSnapshot } from "@/domains/dashboard/service";
import { DashboardClient } from "@/components/dashboard/dashboard-client";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const session = await requirePageSession("/overview");
  const [me, { workspaceId }] = await Promise.all([
    getMe(session.userId),
    resolveAuthorizedWorkspace(null, "VIEWER"),
  ]);

  const timezone = me.profile?.timezone ?? "UTC";
  const snapshot = await getDashboardSnapshot({
    userId: session.userId,
    workspaceId,
    timezone,
    deviceProfile: "DESKTOP",
  });

  return (
    <DashboardClient
      workspaceId={workspaceId}
      displayName={me.profile?.displayName ?? me.name}
      onboardingDone={Boolean(me.profile?.onboardingCompletedAt)}
      initialSnapshot={snapshot}
    />
  );
}
