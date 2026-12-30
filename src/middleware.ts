import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

const PROTECTED_PREFIXES = [
  "/overview",
  "/onboarding",
  "/settings",
  "/workspaces",
  "/tasks",
  "/goals",
  "/habits",
  "/schedule",
  "/knowledge",
  "/finance",
  "/intelligence",
  "/actions",
  "/search",
  "/notifications",
  "/integrations",
  "/analytics",
];

/**
 * Fast cookie-presence gate only — real database session validation happens in
 * every Server Component and API route handler via requireSession().
 */
export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const requiresAuth = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (!requiresAuth) {
    return NextResponse.next();
  }

  const sessionCookie = getSessionCookie(request);
  if (!sessionCookie) {
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    const proto =
      request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "");
    const redirectOrigin = host ? `${proto}://${host}` : request.url;
    const signInUrl = new URL("/sign-in", redirectOrigin);
    signInUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(signInUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
