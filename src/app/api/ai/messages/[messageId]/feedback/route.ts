import { z } from "zod";
import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { recordMessageFeedback } from "@/domains/intelligence/service";

export const dynamic = "force-dynamic";

const schema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  feedback: z.enum(["helpful", "incorrect"]),
  note: z.string().trim().max(400).optional(),
});

export async function POST(request: Request, context: { params: Promise<{ messageId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { messageId } = await context.params;
    const body = await request.json();
    const parsed = schema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const updated = await recordMessageFeedback({
      workspaceId,
      userId: session.userId,
      messageId,
      feedback: parsed.feedback,
      note: parsed.note,
    });
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
