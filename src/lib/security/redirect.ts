/**
 * Sanitizes post-authentication redirect paths to prevent open-redirect vulnerabilities.
 * Only permits same-origin relative paths starting with a single "/".
 */
export function sanitizeNextPath(raw: string | null | undefined, fallback = "/overview"): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  if (trimmed.startsWith("/sign-in") || trimmed.startsWith("/register")) {
    return fallback;
  }
  return trimmed;
}
