import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { importCsvCommitSchema } from "@/domains/finance/schemas";
import { commitCsvImport } from "@/domains/finance/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const parsed = importCsvCommitSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const committed = await commitCsvImport({
      workspaceId,
      ownerUserId: session.userId,
      fileName: parsed.fileName,
      csvText: parsed.csvText,
      defaultCurrency: parsed.defaultCurrency,
      accountId: parsed.accountId,
      mapping: parsed.mapping,
      skipDuplicates: parsed.skipDuplicates,
      requestId,
    });
    return jsonSuccess(committed, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
