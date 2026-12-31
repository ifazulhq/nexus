import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { addPriceObservationSchema } from "@/domains/shopping/schemas";
import { addPriceObservation } from "@/domains/shopping/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const parsed = addPriceObservationSchema.parse(await request.json());
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const result = await addPriceObservation(workspaceId, session.userId, id, parsed);
    return jsonSuccess(result, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
