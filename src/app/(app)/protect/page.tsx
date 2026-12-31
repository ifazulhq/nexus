import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { getProtectSnapshot } from "@/domains/protect/service";
import { ProtectClient } from "@/components/protect/protect-client";

export const dynamic = "force-dynamic";

export default async function ProtectPage() {
  const session = await requirePageSession("/protect");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");
  const snapshot = await getProtectSnapshot(workspaceId, session.userId, null);

  return <ProtectClient workspaceId={workspaceId} initialData={snapshot} />;
}
