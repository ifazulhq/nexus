import { AppError, generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { uploadDocument } from "@/domains/documents/service";
import { MAX_DOCUMENT_BYTES } from "@/domains/documents/validation";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (contentLength > MAX_DOCUMENT_BYTES + 1024 * 1024) {
      throw new AppError("VALIDATION_ERROR", "Upload exceeds maximum request size.", 413);
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new AppError("VALIDATION_ERROR", "Please attach a file in the 'file' field.", 400);
    }

    const workspaceIdParam = formData.get("workspaceId");
    const folderIdParam = formData.get("folderId");
    const isReceiptParam = formData.get("isReceipt");
    const tagsParam = formData.get("tags");

    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      typeof workspaceIdParam === "string" ? workspaceIdParam : null,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );

    const buffer = Buffer.from(await file.arrayBuffer());
    const tags =
      typeof tagsParam === "string"
        ? tagsParam
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        : [];

    const created = await uploadDocument({
      workspaceId,
      ownerUserId: session.userId,
      fileName: file.name,
      declaredMime: file.type,
      buffer,
      folderId:
        typeof folderIdParam === "string" && folderIdParam.trim() ? folderIdParam.trim() : null,
      isReceipt: isReceiptParam === "true",
      tags,
      requestId,
    });

    return jsonSuccess(created, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
