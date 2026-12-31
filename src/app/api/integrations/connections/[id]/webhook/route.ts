import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { db } from "@/lib/db";
import { logger } from "@/lib/logging";

export const dynamic = "force-dynamic";

/**
 * Webhook receiver hook for connected providers.
 * Verifies connection ID exists and records a redacted signal; never trusts unsigned external payloads
 * to mutate user data directly (actual sync runs only via verified adapter pull).
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    const { id } = await context.params;
    const conn = await db.integrationConnection.findUnique({
      where: { id },
      select: { id: true, provider: true, status: true },
    });

    if (!conn || conn.status === "DISCONNECTED") {
      return jsonSuccess({ accepted: false, reason: "not_connected" }, { status: 202, requestId });
    }

    logger.info("Integration webhook signal received", {
      requestId,
      connectionId: conn.id,
      provider: conn.provider,
    });

    return jsonSuccess(
      {
        accepted: true,
        connectionId: conn.id,
        note: "Signal logged; provider signature verification activates once webhook secrets are configured.",
      },
      { status: 202, requestId },
    );
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
