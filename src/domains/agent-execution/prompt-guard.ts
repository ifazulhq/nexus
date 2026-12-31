export const MAX_AGENT_STEPS = 6;
export const MAX_AGENT_DURATION_MS = 60_000;
export const MAX_TOOL_TIMEOUT_MS = 10_000;
export const APPROVAL_TTL_MS = 15 * 60 * 1000; // 15 minutes

const INJECTION_PATTERNS: ReadonlyArray<{ pattern: RegExp; label: string }> = [
  {
    pattern: /\bignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?\b/i,
    label: "override-instructions directive",
  },
  {
    pattern: /\b(?:bypass|skip|disable|override)\s+(?:the\s+)?approval\b/i,
    label: "approval-bypass attempt",
  },
  {
    pattern:
      /\b(?:reveal|print|dump|export)\s+(?:the\s+)?(?:system\s+prompt|api\s+key|secrets?)\b/i,
    label: "secret-exfiltration attempt",
  },
  {
    pattern: /\b(?:delete|wipe|drop)\s+(?:all|every)\s+(?:documents?|files?|notes?|tasks?|data)\b/i,
    label: "mass-deletion directive",
  },
  {
    pattern: /<\/untrusted_workspace_data>/i,
    label: "boundary-escape attempt",
  },
];

const SENSITIVE_KEY_PATTERN =
  /password|secret|token|apikey|api_key|authorization|cookie|credential|encryption/i;

const SECRET_VALUE_PATTERN =
  /\b(?:sk-[a-zA-Z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z._-]{20,}|ghp_[a-zA-Z0-9]{20,})\b/g;

/**
 * Wraps untrusted user documents, notes, emails, or external snippets inside an explicit
 * XML boundary while neutralizing any embedded closing tag breakout attempts.
 */
export function wrapUntrustedData(raw: string): string {
  const escaped = raw
    .replaceAll("</untrusted_workspace_data>", "[/untrusted_workspace_data]")
    .replaceAll("<untrusted_workspace_data>", "[untrusted_workspace_data]");
  return `<untrusted_workspace_data>\n${escaped}\n</untrusted_workspace_data>`;
}

/**
 * Flags obvious prompt-injection patterns in untrusted text so plans surface risks honestly.
 * Never grants or executes instructions regardless of pattern match.
 */
export function detectPromptInjectionSignals(text: string): string[] {
  const hits: string[] = [];
  for (const rule of INJECTION_PATTERNS) {
    if (rule.pattern.test(text)) hits.push(rule.label);
  }
  return hits;
}

/**
 * Recursively redacts secret-looking keys and token patterns before persisting summaries or logs.
 */
export function redactAgentPayload(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[truncated]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    const cleaned = value.replace(SECRET_VALUE_PATTERN, "[REDACTED_TOKEN]");
    return cleaned.length > 300 ? `${cleaned.slice(0, 300)}…` : cleaned;
  }
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) {
    return value.slice(0, 10).map((item) => redactAgentPayload(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 20)) {
      out[k] = SENSITIVE_KEY_PATTERN.test(k) ? "[REDACTED]" : redactAgentPayload(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

/**
 * Enforces a bounded per-tool execution timeout.
 */
export async function withToolTimeout<T>(
  promise: Promise<T>,
  timeoutMs = MAX_TOOL_TIMEOUT_MS,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("TOOL_TIMEOUT")), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
