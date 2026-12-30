import { NextResponse } from "next/server";
import { generateRequestId, handleRouteError } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { exportTransactions } from "@/domains/finance/service";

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
    const format = url.searchParams.get("format") === "json" ? "json" : "csv";
    const fromParam = url.searchParams.get("from");
    const toParam = url.searchParams.get("to");
    const fromDate = fromParam ? new Date(fromParam) : undefined;
    const toDate = toParam ? new Date(toParam) : undefined;
    const result = await exportTransactions({
      workspaceId,
      ownerUserId: session.userId,
      format,
      from: fromDate && !Number.isNaN(fromDate.getTime()) ? fromDate : undefined,
      to: toDate && !Number.isNaN(toDate.getTime()) ? toDate : undefined,
      currency: url.searchParams.get("currency") || undefined,
    });

    return new NextResponse(result.body, {
      status: 200,
      headers: {
        "content-type": result.contentType,
        "content-disposition": `attachment; filename="${result.fileName}"`,
        "x-content-type-options": "nosniff",
        "x-request-id": requestId,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
