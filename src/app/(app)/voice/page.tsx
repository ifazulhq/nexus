import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { getVoiceSnapshot } from "@/domains/voice/service";
import { VoiceClient } from "@/components/voice/voice-client";

export const dynamic = "force-dynamic";

export default async function VoicePage() {
  const session = await requirePageSession("/voice");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");
  const snapshot = await getVoiceSnapshot(workspaceId, session.userId);

  return <VoiceClient workspaceId={workspaceId} initialData={snapshot} />;
}
