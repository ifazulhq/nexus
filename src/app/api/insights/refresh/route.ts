import { z } from "zod";
import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { generateProactiveInsights } from "@/domains/create/insights";

export const dynamic = "force-dynamic";

const refreshSchema = z.object({ workspaceId: z.string().trim().min(1).optional() }).strict();

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const raw = await request.json().catch(() => ({}));
    const parsed = refreshSchema.parse(raw);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const items = await generateProactiveInsights(workspaceId, session.userId);
    return jsonSuccess({ items }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
