export interface ThreatIndicator {
  code: string;
  severity: "LOW" | "MEDIUM" | "HIGH";
  evidence: string;
}

export interface HeuristicAnalysisResult {
  riskLevel: "LOW" | "MEDIUM" | "HIGH";
  score: number;
  indicators: ThreatIndicator[];
  guidance: string;
}

const SUSPICIOUS_TLDS = [".zip", ".mov", ".top", ".xyz", ".click", ".gq", ".tk", ".ml", ".cf"];
const BRAND_IMPERSONATION = [
  { brand: "paypal", pattern: /paypa[l1]|pay-pal/i, realDomain: "paypal.com" },
  {
    brand: "google",
    pattern: /g00gle|g[o0]{2}gle[-.]?(login|verify|secure)/i,
    realDomain: "google.com",
  },
  {
    brand: "microsoft",
    pattern: /micros[o0]ft[-.]?(login|verify|auth|secure)|rnicrosoft/i,
    realDomain: "microsoft.com",
  },
  { brand: "apple", pattern: /apple[-.]?(id|verify|secure|support)/i, realDomain: "apple.com" },
  { brand: "amazon", pattern: /amaz[o0]n[-.]?(verify|secure|refund)/i, realDomain: "amazon.com" },
];
const PHISHING_TEXT_PATTERNS: ReadonlyArray<{
  code: string;
  re: RegExp;
  evidence: string;
  score: number;
}> = [
  {
    code: "URGENCY_PRESSURE",
    re: /\b(urgent|immediately|within 24 hours|account suspended|final notice|act now)\b/i,
    evidence: "Contains high-pressure urgency language commonly used in phishing.",
    score: 25,
  },
  {
    code: "CREDENTIAL_REQUEST",
    re: /\b(verify your password|confirm your pin|one-time code|otp|seed phrase|recovery phrase|social security)\b/i,
    evidence: "Requests sensitive credentials or recovery secrets.",
    score: 45,
  },
  {
    code: "UNEXPECTED_PAYMENT",
    re: /\b(gift card|crypto wallet|wire transfer|unusual login|claim your refund)\b/i,
    evidence: "References unusual payment methods or refund lures.",
    score: 30,
  },
];

export function analyzeUrlOrMessage(
  targetType: "url" | "message",
  rawInput: string,
): HeuristicAnalysisResult {
  const input = rawInput.trim();
  const indicators: ThreatIndicator[] = [];
  let score = 0;

  const candidateUrls: string[] = [];
  if (targetType === "url") {
    candidateUrls.push(input);
  } else {
    const matches = input.match(/https?:\/\/[^\s)]+/gi) ?? [];
    candidateUrls.push(...matches.slice(0, 5));
  }

  for (const rawUrl of candidateUrls) {
    let parsed: URL | null = null;
    try {
      parsed = new URL(rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`);
    } catch {
      indicators.push({
        code: "MALFORMED_URL",
        severity: "MEDIUM",
        evidence: "URL syntax could not be safely parsed.",
      });
      score += 20;
      continue;
    }

    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol === "http:") {
      indicators.push({
        code: "UNENCRYPTED_HTTP",
        severity: "MEDIUM",
        evidence: `Link uses unencrypted http:// (${host}).`,
      });
      score += 20;
    }
    if (parsed.username || parsed.password || rawUrl.includes("@")) {
      indicators.push({
        code: "USERINFO_OBFUSCATION",
        severity: "HIGH",
        evidence: "URL includes '@' userinfo segment which can disguise the real host.",
      });
      score += 45;
    }
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[")) {
      indicators.push({
        code: "RAW_IP_HOST",
        severity: "HIGH",
        evidence: `Host is a raw IP address (${host}) rather than a verified domain.`,
      });
      score += 40;
    }
    if (host.includes("xn--")) {
      indicators.push({
        code: "PUNYCODE_HOMOGRAPH",
        severity: "HIGH",
        evidence: `Internationalized punycode domain (${host}) may imitate look-alike letters.`,
      });
      score += 40;
    }
    if (host.split(".").length >= 5) {
      indicators.push({
        code: "EXCESSIVE_SUBDOMAINS",
        severity: "MEDIUM",
        evidence: `Domain has many nested subdomains (${host}), often used to hide the true root domain.`,
      });
      score += 20;
    }
    if (SUSPICIOUS_TLDS.some((tld) => host.endsWith(tld))) {
      indicators.push({
        code: "HIGH_ABUSE_TLD",
        severity: "MEDIUM",
        evidence: `Uses a TLD frequently observed in short-lived phishing campaigns (${host}).`,
      });
      score += 20;
    }
    for (const rule of BRAND_IMPERSONATION) {
      if (rule.pattern.test(host) && !host.endsWith(rule.realDomain)) {
        indicators.push({
          code: "BRAND_IMPERSONATION",
          severity: "HIGH",
          evidence: `Host "${host}" resembles ${rule.brand} but is not ${rule.realDomain}.`,
        });
        score += 50;
      }
    }
  }

  if (targetType === "message") {
    for (const rule of PHISHING_TEXT_PATTERNS) {
      if (rule.re.test(input)) {
        indicators.push({
          code: rule.code,
          severity: rule.score >= 40 ? "HIGH" : "MEDIUM",
          evidence: rule.evidence,
        });
        score += rule.score;
      }
    }
  }

  const boundedScore = Math.min(100, score);
  const riskLevel: "LOW" | "MEDIUM" | "HIGH" =
    boundedScore >= 50 ? "HIGH" : boundedScore >= 20 ? "MEDIUM" : "LOW";

  const guidance =
    riskLevel === "HIGH"
      ? "Do not click links or share credentials. Navigate directly by typing the official website address or contacting the sender through a verified channel."
      : riskLevel === "MEDIUM"
        ? "Proceed with caution and double-check the sender domain independently. Heuristic checks cannot guarantee safety."
        : "No obvious heuristic red flags detected — note that this offline check does NOT guarantee the link or message is safe. Verify unexpected requests independently.";

  return {
    riskLevel,
    score: boundedScore,
    indicators,
    guidance,
  };
}
