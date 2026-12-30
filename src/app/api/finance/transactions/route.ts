import {
  generateRequestId,
  handleRouteError,
  jsonPaginated,
  jsonSuccess,
} from "@/lib/api/response";
import { assertSameOrigin } from "@/lib/auth/guard";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import {
  createTransactionSchema,
  transactionSourceSchema,
  transactionTypeSchema,
} from "@/domains/finance/schemas";
import { createTransaction, listTransactions } from "@/domains/finance/service";

export const dynamic = "force-dynamic";

function parseOptionalDateQuery(value: string | null): Date | undefined {
  if (!value) return undefined;
  const dt = new Date(value);
  return Number.isNaN(dt.getTime()) ? undefined : dt;
}

export async function GET(request: Request) {
  const requestId = generateRequestId();
  try {
    const url = new URL(request.url);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      url.searchParams.get("workspaceId"),
      "VIEWER",
      { requestHeaders: request.headers, requestId },
    );

    const typeParsed = transactionTypeSchema.safeParse(url.searchParams.get("type") ?? undefined);
    const sourceParsed = transactionSourceSchema.safeParse(
      url.searchParams.get("source") ?? undefined,
    );
    const fromParam = url.searchParams.get("from");
    const toParam = url.searchParams.get("to");
    const limitParam = Number(url.searchParams.get("limit") ?? "50");

    const result = await listTransactions({
      workspaceId,
      ownerUserId: session.userId,
      q: url.searchParams.get("q") ?? undefined,
      type: typeParsed.success ? typeParsed.data : undefined,
      categoryId: url.searchParams.get("categoryId") || undefined,
      accountId: url.searchParams.get("accountId") || undefined,
      currency: url.searchParams.get("currency") || undefined,
      source: sourceParsed.success ? sourceParsed.data : undefined,
      from: parseOptionalDateQuery(fromParam),
      to: parseOptionalDateQuery(toParam),
      cursor: url.searchParams.get("cursor") || undefined,
      limit: Number.isFinite(limitParam) ? limitParam : 50,
    });

    return jsonPaginated(
      result.items,
      {
        nextCursor: result.nextCursor,
        hasMore: result.hasMore,
      },
      { requestId },
    );
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = generateRequestId();
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const parsed = createTransactionSchema.parse(body);
    const { session, workspaceId } = await resolveAuthorizedWorkspace(
      parsed.workspaceId,
      "MEMBER",
      { requestHeaders: request.headers, requestId },
    );
    const created = await createTransaction(workspaceId, session.userId, parsed);
    return jsonSuccess(created, { status: 201, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
