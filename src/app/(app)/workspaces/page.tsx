import { requirePageSession } from "@/lib/auth/guard";
import { listUserWorkspaces } from "@/domains/workspace/service";
import { listMyPendingInvitations } from "@/domains/collaboration/service";
import { WorkspacesClient } from "@/components/workspace/workspaces-client";

export const dynamic = "force-dynamic";

export default async function WorkspacesPage() {
  const session = await requirePageSession("/workspaces");
  const [workspaces, pendingInvitations] = await Promise.all([
    listUserWorkspaces(session.userId),
    listMyPendingInvitations(session.email),
  ]);
  return (
    <WorkspacesClient
      currentUserId={session.userId}
      initialPendingInvitations={pendingInvitations.map((inv) => ({
        id: inv.id,
        workspaceName: inv.workspaceName ?? "Shared workspace",
        invitedByName: inv.invitedByName ?? "Member",
        role: inv.role,
        expiresAt: inv.expiresAt,
      }))}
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
