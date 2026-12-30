import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { createSavingsContributionSchema } from "@/domains/finance/schemas";
import { addSavingsContribution } from "@/domains/finance/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ goalId: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { goalId } = await context.params;
    const body = await request.json();
    const parsed = createSavingsContributionSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const created = await addSavingsContribution(workspaceId, session.userId, goalId, parsed);
    return jsonSuccess(created, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
