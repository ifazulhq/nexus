import { AppError } from "@/lib/api/response";
import {
  detectPromptInjectionSignals,
  withToolTimeout,
  wrapUntrustedData,
} from "@/domains/agent-execution/prompt-guard";
import {
  assertPublicAllowlistedUrl,
  detectBrowserSecurityGate,
  stripHtmlToVisibleText,
} from "./browser-guard";

export interface BrowserFetchOutput {
  url: string;
  host: string;
  httpStatus: number;
  visibleTextWrapped: string;
  injectionSignals: string[];
  securityGateDetected: string | null;
  interactiveModeNote: string;
}

/**
 * Safe read-only browser fetch restricted to explicitly granted HTTPS domains.
 * Blocks SSRF/private hosts, validates redirects, detects CAPTCHA/MFA/paywalls,
 * and frames all extracted text strictly as untrusted data.
 */
export async function fetchAllowlistedPublicPage(
  rawUrl: string,
  allowedDomains: ReadonlyArray<string>,
): Promise<BrowserFetchOutput> {
  const safeUrl = assertPublicAllowlistedUrl(rawUrl, allowedDomains);

  const response = await withToolTimeout(
    fetch(safeUrl.toString(), {
      method: "GET",
      redirect: "manual",
      headers: {
        "User-Agent": "NEXUS-Autopilot/1.0 (Read-Only Fetcher)",
        Accept: "text/html,text/plain;q=0.9",
      },
    }),
    8000,
  );

  // Re-validate redirect targets against the same allowlist + SSRF guard
  if (response.status >= 300 && response.status < 400) {
    const loc = response.headers.get("location");
    if (loc) {
      const nextUrl = new URL(loc, safeUrl).toString();
      assertPublicAllowlistedUrl(nextUrl, allowedDomains);
    }
    throw new AppError(
      "CONFLICT",
      "Page redirected; follow approved target explicitly rather than auto-following redirects.",
      409,
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html") && !contentType.includes("text/plain")) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Unsupported content-type "${contentType || "unknown"}". Only text/html or text/plain is permitted.`,
      400,
    );
  }

  const rawBody = (await response.text()).slice(0, 64_000);
  const visible = contentType.includes("text/html")
    ? stripHtmlToVisibleText(rawBody)
    : rawBody.slice(0, 4000).trim();

  const securityGateDetected = detectBrowserSecurityGate(visible);
  const injectionSignals = detectPromptInjectionSignals(visible);

  return {
    url: safeUrl.toString(),
    host: safeUrl.hostname,
    httpStatus: response.status,
    visibleTextWrapped: wrapUntrustedData(visible),
    injectionSignals,
    securityGateDetected,
    interactiveModeNote: securityGateDetected
      ? `Stopped cleanly: detected ${securityGateDetected}. NEXUS never bypasses CAPTCHA, MFA, or paywalls.`
      : "Read-only fetch completed. Interactive clicking/form-filling requires Phase E2 Desktop Companion pairing.",
  };
}
