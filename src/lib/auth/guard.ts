import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth, buildTrustedOrigins } from "@/lib/auth";
import { getServerEnv } from "@/lib/env";
import { AppError } from "@/lib/api/response";
import { db } from "@/lib/db";
import { getWorkspaceMembership } from "@/domains/workspace/service";
import type { WorkspaceRoleValue } from "@/domains/workspace/schemas";

export interface AuthenticatedContext {
  userId: string;
  sessionId: string;
  email: string;
  name: string;
}

/**
 * Validates the incoming request origin against configured trusted origins for state-changing routes.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) {
    return;
  }
  const allowed = new Set(buildTrustedOrigins(getServerEnv()));
  const host = request.headers.get("host");
  if (host) {
    allowed.add(`http://${host}`);
    allowed.add(`https://${host}`);
  }
  if (!allowed.has(origin)) {
    throw new AppError("FORBIDDEN", "Cross-origin request rejected.", 403);
  }
}

/**
 * Resolves the authenticated session from database-backed Better Auth session storage.
 * Throws 401 UNAUTHORIZED when unauthenticated or when account is not ACTIVE.
 */
export async function requireSession(requestHeaders?: Headers): Promise<AuthenticatedContext> {
  const resolvedHeaders = requestHeaders ?? (await headers());
  const session = await getAuth().api.getSession({ headers: resolvedHeaders });
  if (!session?.user || !session.session) {
    throw new AppError("UNAUTHORIZED", "Please sign in to continue.", 401);
  }

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, email: true, name: true, status: true },
  });

  if (!user || user.status !== "ACTIVE") {
    throw new AppError("UNAUTHORIZED", "Your account session is not active.", 401);
  }

  return {
    userId: user.id,
    sessionId: session.session.id,
    email: user.email,
    name: user.name,
  };
}

/**
 * Server Component helper that redirects unauthenticated visitors to /sign-in.
 */
export async function requirePageSession(returnPath = "/overview"): Promise<AuthenticatedContext> {
  try {
    return await requireSession();
  } catch {
    redirect(`/sign-in?next=${encodeURIComponent(returnPath)}`);
  }
}

/**
 * Full 7-step authorization guard for workspace-scoped API handlers.
 */
export async function requireWorkspaceAccess(
  workspaceId: string,
  minimumRole: WorkspaceRoleValue = "VIEWER",
  options?: { requestHeaders?: Headers; requestId?: string },
) {
  const session = await requireSession(options?.requestHeaders);
  const membership = await getWorkspaceMembership(
    session.userId,
    workspaceId,
    minimumRole,
    options?.requestId,
  );
  return { session, membership };
}
