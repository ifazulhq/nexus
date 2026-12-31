import { NextResponse } from "next/server";
import { generateRequestId, handleRouteError } from "@/lib/api/response";
import { requireSession } from "@/lib/auth/guard";
import { exportFullUserData } from "@/domains/privacy/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const session = await requireSession(request.headers);
    const exported = await exportFullUserData(session.userId, requestId);
    return new NextResponse(JSON.stringify(exported, null, 2), {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="nexus-account-export-${new Date().toISOString().slice(0, 10)}.json"`,
        "x-content-type-options": "nosniff",
        "cache-control": "no-store",
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
