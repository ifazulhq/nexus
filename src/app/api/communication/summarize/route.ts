import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { summarizeThreadSchema } from "@/domains/communication/schemas";
import { summarizeThreadDeterministic } from "@/domains/communication/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const parsed = summarizeThreadSchema.parse(await request.json());
    await resolveAuthorizedWorkspace(parsed.workspaceId, "VIEWER", {
      requestHeaders: request.headers,
      requestId,
    });
    return jsonSuccess(summarizeThreadDeterministic(parsed.threadText, parsed.sourceRef), {
      requestId,
    });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
