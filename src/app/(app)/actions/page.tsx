import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import {
  getWorkerQueueStatus,
  listBackgroundJobs,
  listWorkflowRuns,
  listWorkflows,
} from "@/domains/workflows/service";
import { WorkflowsClient } from "@/components/workflows/workflows-client";

export const dynamic = "force-dynamic";

export default async function ActionsPage() {
  const session = await requirePageSession("/actions");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");

  const [workflows, runs, workerStatus, jobs] = await Promise.all([
    listWorkflows(workspaceId, session.userId),
    listWorkflowRuns({ workspaceId, userId: session.userId }),
    getWorkerQueueStatus(workspaceId),
    listBackgroundJobs(workspaceId),
  ]);

  return (
    <WorkflowsClient
      workspaceId={workspaceId}
      initialWorkflows={workflows}
      initialRuns={runs}
      initialWorkerStatus={workerStatus}
      initialJobs={jobs}
    />
  );
}
