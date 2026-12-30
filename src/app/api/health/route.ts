import { getFeatureAvailability } from "@/lib/env";
import { checkDatabaseHealth } from "@/lib/db";
import { generateRequestId, jsonSuccess } from "@/lib/api/response";
import type { SystemHealthPayload } from "@/types/api";

export const dynamic = "force-dynamic";

export async function GET() {
  const requestId = generateRequestId();
  const [database, capabilities] = await Promise.all([
    checkDatabaseHealth(),
    Promise.resolve(getFeatureAvailability()),
  ]);

  const isHealthy = database.status === "healthy";
  const payload: SystemHealthPayload = {
    status: isHealthy ? "ok" : "degraded",
    service: "nexus-web",
    version: "0.1.0",
    timestamp: new Date().toISOString(),
    checks: { database },
    capabilities,
  };

  return jsonSuccess(payload, {
    status: isHealthy ? 200 : 503,
    requestId,
    headers: { "cache-control": "no-store" },
  });
}
