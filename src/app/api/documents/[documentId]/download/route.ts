import { NextResponse } from "next/server";
import { generateRequestId, handleRouteError } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { readSignedDocumentBytes } from "@/domains/documents/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ documentId: string }> }) {
  const requestId = generateRequestId();
  try {
    const { documentId } = await context.params;
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );

    const { doc, buffer } = await readSignedDocumentBytes({
      documentId,
      workspaceId,
      userId: session.userId,
      expRaw: url.searchParams.get("exp"),
      sigRaw: url.searchParams.get("sig"),
    });

    const requestedInline = url.searchParams.get("disposition") === "inline";
    const safeInline =
      requestedInline &&
      (doc.mimeType === "application/pdf" ||
        doc.mimeType === "image/png" ||
        doc.mimeType === "image/jpeg" ||
        doc.mimeType === "image/webp");
    const safeName = doc.originalName.replace(/["\\\r\n]/g, "_");

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "content-type": doc.mimeType,
        "content-disposition": `${safeInline ? "inline" : "attachment"}; filename="${safeName}"`,
        "content-length": String(buffer.length),
        "x-content-type-options": "nosniff",
        "content-security-policy": "sandbox; default-src 'none'",
        "cache-control": "private, no-store",
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
