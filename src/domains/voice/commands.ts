import { createHash } from "node:crypto";

export interface ParsedVoiceCommand {
  intent: string;
  targetPath: string | null;
  riskLevel: "LOW" | "MEDIUM" | "HIGH";
  requiresApproval: boolean;
  reason: string;
  approvalHash: string | null;
}

const NAVIGATION_ROUTES: ReadonlyArray<{ keywords: string[]; path: string; label: string }> = [
  { keywords: ["overview", "home", "dashboard"], path: "/overview", label: "Overview" },
  { keywords: ["intelligence", "chat", "assistant"], path: "/intelligence", label: "Intelligence" },
  { keywords: ["schedule", "calendar", "events"], path: "/schedule", label: "Schedule" },
  { keywords: ["tasks", "goals", "habits"], path: "/tasks", label: "Goals & Tasks" },
  { keywords: ["finance", "money", "budget"], path: "/finance", label: "Finance" },
  { keywords: ["shopping", "groceries", "wishlist"], path: "/shopping", label: "Shopping" },
  {
    keywords: ["daily life", "travel", "household", "life admin"],
    path: "/life",
    label: "Daily Life",
  },
  { keywords: ["learning", "flashcards", "quiz", "study"], path: "/learning", label: "Learning" },
  { keywords: ["wellness", "workout", "sleep", "water"], path: "/wellness", label: "Wellness" },
  {
    keywords: ["communication", "email", "inbox", "drafts"],
    path: "/communication",
    label: "Communication",
  },
  { keywords: ["knowledge", "notes"], path: "/knowledge", label: "Knowledge" },
  { keywords: ["documents", "receipts"], path: "/documents", label: "Documents" },
  { keywords: ["create studio", "create"], path: "/create", label: "Create Studio" },
  { keywords: ["actions", "workflows"], path: "/actions", label: "Actions" },
  { keywords: ["integrations"], path: "/integrations", label: "Integrations" },
  { keywords: ["settings"], path: "/settings", label: "Settings" },
];

const SENSITIVE_PATTERNS: ReadonlyArray<{ re: RegExp; intent: string; reason: string }> = [
  {
    re: /\b(send|reply|forward)\b.*\b(email|mail|draft|message)\b/i,
    intent: "communication.send_email",
    reason:
      "Sending external email requires the exact same explicit approval gate as text commands.",
  },
  {
    re: /\b(delete|remove|wipe|purge|destroy)\b/i,
    intent: "destructive.delete",
    reason:
      "Destructive actions requested by voice require explicit confirmation before execution.",
  },
  {
    re: /\b(pay|transfer|wire|purchase|buy|charge|withdraw)\b/i,
    intent: "finance.payment_action",
    reason: "Financial or payment actions cannot be executed by voice without explicit approval.",
  },
  {
    re: /\b(revoke|disconnect|reset password|cancel subscription)\b/i,
    intent: "security.account_change",
    reason: "Security and subscription changes require explicit confirmation.",
  },
];

export function computeVoiceApprovalHash(input: {
  transcript: string;
  intent: string;
  workspaceId: string;
  userId: string;
}): string {
  const canonical = JSON.stringify({
    intent: input.intent,
    transcript: input.transcript.trim(),
    userId: input.userId,
    workspaceId: input.workspaceId,
  });
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

export function classifyVoiceCommand(input: {
  transcript: string;
  workspaceId: string;
  userId: string;
}): ParsedVoiceCommand {
  const text = input.transcript.trim();
  const lower = text.toLowerCase();

  // Check sensitive patterns FIRST so "go to email and send email" is gated!
  for (const rule of SENSITIVE_PATTERNS) {
    if (rule.re.test(text)) {
      return {
        intent: rule.intent,
        targetPath: null,
        riskLevel: "HIGH",
        requiresApproval: true,
        reason: rule.reason,
        approvalHash: computeVoiceApprovalHash({
          transcript: text,
          intent: rule.intent,
          workspaceId: input.workspaceId,
          userId: input.userId,
        }),
      };
    }
  }

  // Spoken navigation
  if (/\b(open|go to|navigate to|show|take me to)\b/i.test(lower)) {
    for (const route of NAVIGATION_ROUTES) {
      if (route.keywords.some((kw) => lower.includes(kw))) {
        return {
          intent: `navigate.${route.path.replace("/", "")}`,
          targetPath: route.path,
          riskLevel: "LOW",
          requiresApproval: false,
          reason: `Safe navigation command to ${route.label}.`,
          approvalHash: null,
        };
      }
    }
  }

  return {
    intent: "note.recorded",
    targetPath: null,
    riskLevel: "LOW",
    requiresApproval: false,
    reason: "Transcript recorded privately with no automated side effects.",
    approvalHash: null,
  };
}
