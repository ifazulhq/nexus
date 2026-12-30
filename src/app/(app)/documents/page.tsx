import { requirePageSession } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { getServerEnv } from "@/lib/env";
import { listFolders } from "@/domains/knowledge/service";
import { listAccounts, listCategories } from "@/domains/finance/service";
import {
  isOcrProviderConfigured,
  listDocuments,
  listReceiptExtractions,
} from "@/domains/documents/service";
import { DocumentsClient } from "@/components/documents/documents-client";

export const dynamic = "force-dynamic";

export default async function DocumentsPage() {
  const session = await requirePageSession("/documents");
  const { workspaceId } = await resolveAuthorizedWorkspace(null, "VIEWER");
  const env = getServerEnv();

  const [documents, receipts, folders, categories, accounts] = await Promise.all([
    listDocuments({ workspaceId, ownerUserId: session.userId }),
    listReceiptExtractions(workspaceId, session.userId),
    listFolders(workspaceId),
    listCategories(workspaceId),
    listAccounts(workspaceId, session.userId),
  ]);

  return (
    <DocumentsClient
      workspaceId={workspaceId}
      storageDriver={env.STORAGE_DRIVER}
      ocrConfigured={isOcrProviderConfigured()}
      initialDocuments={documents}
      initialReceipts={receipts}
      folders={folders.map((f) => ({ id: f.id, name: f.name }))}
      categories={categories.map((c) => ({ id: c.id, name: c.name, type: c.type }))}
      accounts={accounts
        .filter((a) => !a.isArchived)
        .map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
    />
  );
}
