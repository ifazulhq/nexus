import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { listFolders, listNotes } from "@/domains/knowledge/service";
import { KnowledgeClient } from "@/components/knowledge/knowledge-client";

export const dynamic = "force-dynamic";

export default async function KnowledgePage() {
  await requirePageSession("/knowledge");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");
  const [folders, notes] = await Promise.all([
    listFolders(workspaceId),
    listNotes({ workspaceId }),
  ]);

  return (
    <KnowledgeClient workspaceId={workspaceId} initialFolders={folders} initialNotes={notes} />
  );
}
