import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { getLearningSnapshot } from "@/domains/learning/service";
import { LearningClient } from "@/components/learning/learning-client";

export const dynamic = "force-dynamic";

export default async function LearningPage() {
  const session = await requirePageSession("/learning");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");
  const snapshot = await getLearningSnapshot(workspaceId, session.userId);

  return <LearningClient workspaceId={workspaceId} initialData={snapshot} />;
}
