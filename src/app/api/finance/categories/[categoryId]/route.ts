import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { updateCategorySchema } from "@/domains/finance/schemas";
import { deleteCategory, updateCategory } from "@/domains/finance/service";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ categoryId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { categoryId } = await context.params;
    const body = await request.json();
    const parsed = updateCategorySchema.parse(body);
    const { workspaceId } = await resolveAuthorizedWorkspace(parsed.workspaceId, "MEMBER", {
      requestHeaders: request.headers,
      requestId,
    });
    const updated = await updateCategory(workspaceId, categoryId, parsed);
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ categoryId: string }> },
) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { categoryId } = await context.params;
    const url = new URL(request.url);
    const { workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    await deleteCategory(workspaceId, categoryId);
    return jsonSuccess({ deleted: true }, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
