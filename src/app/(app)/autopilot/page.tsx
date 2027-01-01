import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { getAutopilotSnapshot } from "@/domains/autopilot/service";
import { AutopilotClient } from "@/components/autopilot/autopilot-client";

export const dynamic = "force-dynamic";

export default async function AutopilotPage() {
  const session = await requirePageSession("/autopilot");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");
  const snapshot = await getAutopilotSnapshot(workspaceId, session.userId);

  return <AutopilotClient workspaceId={workspaceId} initialData={snapshot} />;
}
