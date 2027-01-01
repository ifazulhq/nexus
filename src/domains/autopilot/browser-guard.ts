import { AppError } from "@/lib/api/response";

const BLOCKED_HOST_PATTERNS: ReadonlyArray<RegExp> = [
  /^localhost$/i,
  /\.localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /^127\./,
  /^10\./,
  /^0\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^\[?::1\]?$/,
  /^\[?fe80:/i,
  /^\[?fc00:/i,
  /^\[?fd/i,
];

const SECURITY_CHALLENGE_PATTERNS: ReadonlyArray<{ re: RegExp; label: string }> = [
  {
    re: /\b(recaptcha|hcaptcha|turnstile|cf-challenge|verify you are human)\b/i,
    label: "CAPTCHA / bot check",
  },
  {
    re: /\b(two-factor|2fa|multi-factor|one-time passcode|enter verification code)\b/i,
    label: "MFA prompt",
  },
  { re: /\b(subscribe to continue reading|paywall)\b/i, label: "Paywall gate" },
];

export function assertPublicAllowlistedUrl(
  rawUrl: string,
  allowedDomains: ReadonlyArray<string>,
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new AppError("VALIDATION_ERROR", "Invalid URL.", 400);
  }

  if (parsed.protocol !== "https:") {
    throw new AppError(
      "FORBIDDEN",
      "Browser agent only allows https:// URLs on explicitly granted domains.",
      403,
    );
  }

  if (parsed.username || parsed.password) {
    throw new AppError("FORBIDDEN", "URLs with embedded credentials are blocked.", 403);
  }

  const host = parsed.hostname.toLowerCase();
  if (BLOCKED_HOST_PATTERNS.some((re) => re.test(host))) {
    throw new AppError("FORBIDDEN", `SSRF guard blocked private/loopback host "${host}".`, 403);
  }

  const normalizedAllow = allowedDomains.map((d) => d.trim().toLowerCase()).filter(Boolean);
  const permitted = normalizedAllow.some(
    (domain) => host === domain || host.endsWith(`.${domain}`),
  );
  if (!permitted) {
    throw new AppError(
      "FORBIDDEN",
      `Domain "${host}" is not in your granted Autopilot domain allowlist.`,
      403,
    );
  }

  return parsed;
}

export function detectBrowserSecurityGate(visibleText: string): string | null {
  for (const rule of SECURITY_CHALLENGE_PATTERNS) {
    if (rule.re.test(visibleText)) return rule.label;
  }
  return null;
}

export function stripHtmlToVisibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 4000);
}
