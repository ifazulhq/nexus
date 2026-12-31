import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { getAIProvidersStatus } from "@/lib/ai/registry";
import { getAIUsageSummary, listConversations } from "@/domains/intelligence/service";
import { listMemories } from "@/domains/memory/service";
import { listAgentRuns } from "@/domains/agent-execution/service";
import { listPublicToolCatalog } from "@/domains/agent-execution/tools";
import { IntelligenceClient } from "@/components/intelligence/intelligence-client";

export const dynamic = "force-dynamic";

export default async function IntelligencePage() {
  const session = await requirePageSession("/intelligence");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");

  const [conversations, memories, usage, agentRuns] = await Promise.all([
    listConversations({ workspaceId, userId: session.userId }),
    listMemories({ userId: session.userId, workspaceId }),
    getAIUsageSummary(session.userId, workspaceId),
    listAgentRuns({ workspaceId, userId: session.userId }),
  ]);

  return (
    <IntelligenceClient
      workspaceId={workspaceId}
      initialConversations={conversations}
      initialMemories={memories}
      initialProviderStatus={getAIProvidersStatus()}
      initialUsage={usage}
      initialRuns={agentRuns}
      toolCatalog={listPublicToolCatalog()}
    />
  );
}
