import { generateRequestId, handleRouteError } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { readSignedExportBytes } from "@/domains/create/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ exportId: string }> }) {
  const requestId = generateRequestId();
  try {
    const { exportId } = await context.params;
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );

    const { job, bytes } = await readSignedExportBytes({
      exportId,
      workspaceId,
      userId: session.userId,
      expRaw: url.searchParams.get("exp"),
      sigRaw: url.searchParams.get("sig"),
    });

    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "content-type": job.mimeType,
        "content-disposition": `attachment; filename="${job.fileName.replace(/["\\]/g, "")}"`,
        "x-content-type-options": "nosniff",
        "cache-control": "private, no-store",
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
