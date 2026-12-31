import { z } from "zod";
import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin, requireSession } from "@/lib/auth/guard";
import { assertOpsAdmin, toggleFeatureFlag } from "@/domains/admin/service";

export const dynamic = "force-dynamic";

const schema = z.object({ enabled: z.boolean() }).strict();

export async function PATCH(request: Request, context: { params: Promise<{ key: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const session = await requireSession(request.headers);
    assertOpsAdmin(session.email);
    const { key } = await context.params;
    const parsed = schema.parse(await request.json());
    return jsonSuccess(await toggleFeatureFlag(session.userId, key, parsed.enabled), {
      requestId,
    });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
