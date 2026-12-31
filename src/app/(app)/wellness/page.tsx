import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { getWellnessSnapshot } from "@/domains/wellness/service";
import { WellnessClient } from "@/components/wellness/wellness-client";

export const dynamic = "force-dynamic";

export default async function WellnessPage() {
  const session = await requirePageSession("/wellness");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");
  const snapshot = await getWellnessSnapshot(workspaceId, session.userId);

  return <WellnessClient workspaceId={workspaceId} initialData={snapshot} />;
}
