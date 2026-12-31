import { generateRequestId, handleRouteError } from "@/lib/api/response";
import { requireSession } from "@/lib/auth/guard";
import { getWorkspaceMembership } from "@/domains/workspace/service";
import { listSharedActivityFeed } from "@/domains/collaboration/service";

export const dynamic = "force-dynamic";

/**
 * Real-time SSE stream for shared workspace activity events.
 * Strictly re-verifies active membership before opening and before emitting updates,
 * so removed members immediately stop receiving workspace events.
 */
export async function GET(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const requestId = generateRequestId();
  try {
    const { workspaceId } = await context.params;
    const session = await requireSession(request.headers);
    await getWorkspaceMembership(session.userId, workspaceId, "VIEWER", requestId);

    const encoder = new TextEncoder();
    const sendSse = (event: string, data: unknown) =>
      encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let lastSeenIso = new Date().toISOString();
        controller.enqueue(sendSse("connected", { workspaceId, timestamp: lastSeenIso }));

        const startedAt = Date.now();
        const maxDurationMs = 24_000;

        while (!request.signal.aborted && Date.now() - startedAt < maxDurationMs) {
          await new Promise<void>((resolve) => {
            const t = setTimeout(resolve, 3_000);
            request.signal.addEventListener(
              "abort",
              () => {
                clearTimeout(t);
                resolve();
              },
              { once: true },
            );
          });
          if (request.signal.aborted) break;

          try {
            // Re-verify active membership on every tick (handles immediate removal!)
            await getWorkspaceMembership(session.userId, workspaceId, "VIEWER", requestId);
            const events = await listSharedActivityFeed(session.userId, workspaceId, lastSeenIso);
            if (events.length > 0) {
              lastSeenIso = events[0]!.createdAt;
              controller.enqueue(sendSse("activity", { items: events }));
            }
          } catch {
            controller.enqueue(sendSse("revoked", { workspaceId }));
            break;
          }
        }
        controller.close();
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
