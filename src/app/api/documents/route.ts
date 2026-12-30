import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { listDocuments } from "@/domains/documents/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const isReceiptParam = url.searchParams.get("isReceipt");
    const items = await listDocuments({
      workspaceId,
      ownerUserId: session.userId,
      folderId: url.searchParams.get("folderId") || undefined,
      isReceipt: isReceiptParam === "true" ? true : isReceiptParam === "false" ? false : undefined,
      q: url.searchParams.get("q") ?? undefined,
    });
    return jsonSuccess({ items }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
