import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { listIntegrations } from "@/domains/integrations/service";
import { IntegrationsClient } from "@/components/integrations/integrations-client";

export const dynamic = "force-dynamic";

export default async function IntegrationsPage({
  searchParams,
}: {
  searchParams: Promise<{ connected?: string; error?: string }>;
}) {
  const session = await requirePageSession("/integrations");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");
  const [data, params] = await Promise.all([
    listIntegrations(workspaceId, session.userId),
    searchParams,
  ]);

  return (
    <IntegrationsClient
      workspaceId={workspaceId}
      initialEncryptionReady={data.encryptionReady}
      initialProviders={data.providers}
      initialConnectedProvider={params.connected ?? null}
      initialErrorCode={params.error ?? null}
    />
  );
}
