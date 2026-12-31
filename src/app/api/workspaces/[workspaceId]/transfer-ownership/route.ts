import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin, requireSession } from "@/lib/auth/guard";
import { transferOwnershipSchema } from "@/domains/collaboration/schemas";
import { transferWorkspaceOwnership } from "@/domains/collaboration/service";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ workspaceId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { workspaceId } = await context.params;
    const session = await requireSession(request.headers);
    const body = await request.json();
    const parsed = transferOwnershipSchema.parse(body);
    const result = await transferWorkspaceOwnership({
      actorUserId: session.userId,
      workspaceId,
      newOwnerUserId: parsed.newOwnerUserId,
      requestId,
    });
    return jsonSuccess(result, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
