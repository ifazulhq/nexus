import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import {
  getFinanceSummary,
  listCategories,
  listImportBatches,
  listTransactions,
} from "@/domains/finance/service";
import { FinanceClient } from "@/components/finance/finance-client";

export const dynamic = "force-dynamic";

export default async function FinancePage() {
  const session = await requirePageSession("/finance");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");

  const [summary, txResult, categories, imports] = await Promise.all([
    getFinanceSummary({ workspaceId, ownerUserId: session.userId }),
    listTransactions({ workspaceId, ownerUserId: session.userId, limit: 100 }),
    listCategories(workspaceId),
    listImportBatches(workspaceId, session.userId),
  ]);

  return (
    <FinanceClient
      workspaceId={workspaceId}
      initialSummary={summary}
      initialTransactions={txResult.items}
      initialCategories={categories}
      initialImports={imports}
    />
  );
}
