import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { confirmReceiptSchema } from "@/domains/documents/schemas";
import { confirmReceiptToTransaction } from "@/domains/documents/service";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ extractionId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { extractionId } = await context.params;
    const body = await request.json();
    const parsed = confirmReceiptSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const result = await confirmReceiptToTransaction(
      workspaceId,
      session.userId,
      extractionId,
      parsed,
      requestId,
    );
    return jsonSuccess(result, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
