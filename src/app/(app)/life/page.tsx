import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { getHouseholdSnapshot, getLifeAdminSnapshot, listTrips } from "@/domains/life/service";
import { LifeClient } from "@/components/life/life-client";

export const dynamic = "force-dynamic";

export default async function LifePage() {
  const session = await requirePageSession("/life");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");

  const [trips, household, admin] = await Promise.all([
    listTrips(workspaceId),
    getHouseholdSnapshot(workspaceId),
    getLifeAdminSnapshot(workspaceId, session.userId),
  ]);

  return (
    <LifeClient
      workspaceId={workspaceId}
      initialTrips={trips}
      initialHousehold={household}
      initialAdmin={admin}
    />
  );
}
