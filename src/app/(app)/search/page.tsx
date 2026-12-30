import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { listFolders } from "@/domains/knowledge/service";
import { searchWorkspace } from "@/domains/search/service";
import { SearchClient } from "@/components/search/search-client";

export const dynamic = "force-dynamic";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const session = await requirePageSession("/search");
  const [{ workspaceId }, params] = await Promise.all([
    resolveAuthorizedWorkspace(null, "VIEWER"),
    searchParams,
  ]);
  const initialQuery = (params.q ?? "").trim();

  const [folders, searchOut] = await Promise.all([
    listFolders(workspaceId),
    initialQuery
      ? searchWorkspace({ workspaceId, userId: session.userId, query: initialQuery, limit: 60 })
      : Promise.resolve({ results: [] }),
  ]);

  return (
    <SearchClient
      workspaceId={workspaceId}
      initialQuery={initialQuery}
      initialResults={searchOut.results}
      folders={folders.map((f) => ({ id: f.id, name: f.name }))}
    />
  );
}
