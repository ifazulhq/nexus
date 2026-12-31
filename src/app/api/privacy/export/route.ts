import { NextResponse } from "next/server";
import { generateRequestId, handleRouteError } from "@/lib/api/response";
import { requireSession } from "@/lib/auth/guard";
import { exportFullUserData, exportFullUserSummaryCsv } from "@/domains/privacy/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const session = await requireSession(request.headers);
    const url = new URL(request.url);
    const format = url.searchParams.get("format") === "csv" ? "csv" : "json";
    const dateSlug = new Date().toISOString().slice(0, 10);

    if (format === "csv") {
      const csv = await exportFullUserSummaryCsv(session.userId, requestId);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="nexus-personal-export-${dateSlug}.csv"`,
          "x-content-type-options": "nosniff",
          "cache-control": "no-store",
          "x-request-id": requestId,
        },
      });
    }

    const payload = await exportFullUserData(session.userId, requestId);
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="nexus-personal-export-${dateSlug}.json"`,
        "x-content-type-options": "nosniff",
        "cache-control": "no-store",
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
