import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { getCommunicationSnapshot } from "@/domains/communication/service";
import { CommunicationClient } from "@/components/communication/communication-client";

export const dynamic = "force-dynamic";

export default async function CommunicationPage() {
  const session = await requirePageSession("/communication");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");
  const snapshot = await getCommunicationSnapshot(workspaceId, session.userId);

  return <CommunicationClient workspaceId={workspaceId} initialData={snapshot} />;
}
