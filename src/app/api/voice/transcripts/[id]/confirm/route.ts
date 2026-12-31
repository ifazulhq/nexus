import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { confirmVoiceCommandSchema } from "@/domains/voice/schemas";
import { resolveVoiceCommand } from "@/domains/voice/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const parsed = confirmVoiceCommandSchema.parse(await request.json());
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    return jsonSuccess(await resolveVoiceCommand(workspaceId, session.userId, id, parsed), {
      requestId,
    });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
