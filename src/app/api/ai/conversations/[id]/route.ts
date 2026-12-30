import { z } from "zod";
import { generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import {
  deleteConversation,
  getConversationWithMessages,
  renameConversation,
} from "@/domains/intelligence/service";

export const dynamic = "force-dynamic";

const renameSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  title: z.string().trim().min(1).max(120),
});

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    const { id } = await context.params;
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );
    const convo = await getConversationWithMessages(workspaceId, session.userId, id);
    return jsonSuccess(convo, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = renameSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const updated = await renameConversation(workspaceId, session.userId, id, parsed.title);
    return jsonSuccess(updated, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const { id } = await context.params;
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const deleted = await deleteConversation(workspaceId, session.userId, id, requestId);
    return jsonSuccess(deleted, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
