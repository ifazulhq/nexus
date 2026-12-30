import { requirePageSession } from "@/lib/auth/guard";
import { listUserWorkspaces } from "@/domains/workspace/service";
import { WorkspacesClient } from "@/components/workspace/workspaces-client";

export const dynamic = "force-dynamic";

export default async function WorkspacesPage() {
  const session = await requirePageSession("/workspaces");
  const workspaces = await listUserWorkspaces(session.userId);
  return (
    <WorkspacesClient
      initialWorkspaces={workspaces.map((ws) => ({
        id: ws.id,
        name: ws.name,
        slug: ws.slug,
        type: ws.type,
        role: ws.role,
        memberCount: ws.memberCount,
      }))}
    />
  );
}
