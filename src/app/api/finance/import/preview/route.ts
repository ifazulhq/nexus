import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { importCsvPreviewSchema } from "@/domains/finance/schemas";
import { previewCsvImport } from "@/domains/finance/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const parsed = importCsvPreviewSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const preview = await previewCsvImport({
      workspaceId,
      ownerUserId: session.userId,
      fileName: parsed.fileName,
      csvText: parsed.csvText,
      defaultCurrency: parsed.defaultCurrency,
      accountId: parsed.accountId,
      mapping: parsed.mapping,
    });
    return jsonSuccess(preview, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
