import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { getAIProvidersStatus } from "@/lib/ai/registry";
import { listArtifacts, listExportJobs } from "@/domains/create/service";
import { listProactiveInsights } from "@/domains/create/insights";
import { CreateStudioClient } from "@/components/create/create-studio-client";

export const dynamic = "force-dynamic";

export default async function CreateStudioPage() {
  const session = await requirePageSession("/create");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");

  const [artifacts, exports, insights] = await Promise.all([
    listArtifacts(workspaceId, session.userId),
    listExportJobs(workspaceId, session.userId),
    listProactiveInsights(workspaceId, session.userId),
  ]);

  const aiConfigured = getAIProvidersStatus().providers.some((p) => p.configured);

  return (
    <CreateStudioClient
      workspaceId={workspaceId}
      aiConfigured={aiConfigured}
      initialArtifacts={artifacts}
      initialExports={exports}
      initialInsights={insights}
    />
  );
}
