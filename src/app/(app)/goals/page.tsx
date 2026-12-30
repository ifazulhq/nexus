import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { listGoals } from "@/domains/goals/service";
import { GoalsClient } from "@/components/goals/goals-client";

export const dynamic = "force-dynamic";

export default async function GoalsPage() {
  await requirePageSession("/goals");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");
  const goals = await listGoals(workspaceId);
  return <GoalsClient workspaceId={workspaceId} initialGoals={goals} />;
}
