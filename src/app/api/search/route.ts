import { AppError, generateRequestId, handleRouteError, jsonSuccess } from "@/lib/api/response";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { apiRateLimiter } from "@/lib/security/rate-limit";
import { searchEntityTypeSchema, searchQuerySchema } from "@/domains/search/schemas";
import { searchWorkspace } from "@/domains/search/service";

export const dynamic = "force-dynamic";

function parseOptionalDate(raw: string | undefined): Date | undefined {
  if (!raw || !raw.trim()) return undefined;
  const dt = new Date(raw);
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

    const rate = apiRateLimiter.check(`search:${session.userId}`, 60, 60_000);
    if (!rate.allowed) {
      throw new AppError(
        "RATE_LIMITED",
        "Too many search requests. Please wait a moment and try again.",
        429,
        { retryAfterSeconds: rate.retryAfterSeconds },
      );
    }

    const rawTypes = url.searchParams.get("types");
    const parsedTypes = rawTypes
      ? rawTypes
          .split(",")
          .map((t) => searchEntityTypeSchema.safeParse(t.trim()))
          .filter((r) => r.success)
          .map((r) => r.data)
      : undefined;

    const limitNum = Number(url.searchParams.get("limit") ?? "40");
    const parsed = searchQuerySchema.parse({
      workspaceId,
      q: url.searchParams.get("q") ?? "",
      types: parsedTypes && parsedTypes.length > 0 ? parsedTypes : undefined,
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      folderId: url.searchParams.get("folderId") || undefined,
      category: url.searchParams.get("category") || undefined,
      limit: Number.isFinite(limitNum) ? limitNum : 40,
    });

    const data = await searchWorkspace({
      workspaceId,
      userId: session.userId,
      query: parsed.q,
      types: parsed.types,
      from: parseOptionalDate(parsed.from),
      to: parseOptionalDate(parsed.to),
      folderId: parsed.folderId,
      category: parsed.category,
      limit: parsed.limit,
    });

    return jsonSuccess(data, { requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
