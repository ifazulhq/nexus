import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { createReceiptProposalSchema } from "@/domains/documents/schemas";
import { proposeReceiptExtraction } from "@/domains/documents/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ documentId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { documentId } = await context.params;
    const body = await request.json();
    const parsed = createReceiptProposalSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const created = await proposeReceiptExtraction(workspaceId, session.userId, documentId, parsed);
    return jsonSuccess(created, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
