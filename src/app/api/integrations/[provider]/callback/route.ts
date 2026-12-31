import { NextResponse } from "next/server";
import { generateRequestId } from "@/lib/api/response";
import { getServerEnv } from "@/lib/env";
import { resolveAuthorizedWorkspace } from "@/lib/auth/workspace";
import { completeOAuthCallback } from "@/domains/integrations/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ provider: string }> }) {
  const requestId = generateRequestId();
  const base = getServerEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  try {
    const { provider } = await context.params;
    const url = new URL(request.url);
    const oauthErr = url.searchParams.get("error");
    if (oauthErr) {
      return NextResponse.redirect(
        `${base}/integrations?error=${encodeURIComponent(oauthErr.slice(0, 80))}`,
      );
    }

    const code = url.searchParams.get("code") ?? "";
    const state = url.searchParams.get("state") ?? "";
    const workspaceIdParam = url.searchParams.get("workspaceId");

    if (!code || !state) {
      return NextResponse.redirect(`${base}/integrations?error=missing_oauth_params`);
    }

    const { session, workspaceId } = await resolveAuthorizedWorkspace(workspaceIdParam, "MEMBER", {
      requestHeaders: request.headers,
      requestId,
    });

    await completeOAuthCallback({
      workspaceId,
      userId: session.userId,
      providerId: provider,
      code,
      state,
      requestId,
    });

    return NextResponse.redirect(`${base}/integrations?connected=${encodeURIComponent(provider)}`);
  } catch {
    return NextResponse.redirect(`${base}/integrations?error=callback_failed`);
  }
}
