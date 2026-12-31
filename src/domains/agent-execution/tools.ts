import type { AgentRiskLevel } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { listTasks, getTaskById, createTask } from "@/domains/tasks/service";
import { listNotes, getNoteById, createNote } from "@/domains/knowledge/service";
import { listCalendarOccurrences, getEventById, createEvent } from "@/domains/calendar/service";
import { createReminder } from "@/domains/reminders/service";
import { listDocuments, getDocumentById, deleteDocument } from "@/domains/documents/service";
import {
  getFinanceSummary,
  getTransactionById,
  createTransaction,
  updateTransaction,
} from "@/domains/finance/service";
import {
  positiveMoneySchema,
  currencySchema,
  transactionTypeSchema,
} from "@/domains/finance/schemas";
import type { WorkspaceRoleValue } from "@/domains/workspace/schemas";
import { MAX_TOOL_TIMEOUT_MS } from "./prompt-guard";

export type ToolCategory = "read" | "low_risk_write" | "sensitive_write";

export interface ToolExecutionContext {
  userId: string;
  workspaceId: string;
  role: WorkspaceRoleValue;
  idempotencyKey: string;
  requestId?: string;
}

export interface ToolVerificationResult {
  status: "VERIFIED" | "FAILED" | "UNVERIFIED" | "NOT_APPLICABLE";
  note: string;
}

export interface RegisteredToolDefinition {
  name: string;
  category: ToolCategory;
  description: string;
  minimumRole: WorkspaceRoleValue;
  riskLevel: AgentRiskLevel;
  /**
   * Server-enforced policy: HIGH and CRITICAL_EXTERNAL tools ALWAYS require explicit
   * hash-bound human approval. Neither models nor client payloads may override this.
   */
  requiresApproval: boolean;
  timeoutMs: number;
  idempotencyBehavior: string;
  inputSchema: z.ZodTypeAny;
  outputSchema: z.ZodTypeAny;
  describeApproval?: (
    input: Record<string, unknown>,
    workspaceId: string,
  ) => {
    summary: string;
    destination: string;
    affectedData: string;
    estimatedCost?: string | null;
    riskExplanation: string;
  };
  execute: (ctx: ToolExecutionContext, parsedInput: Record<string, unknown>) => Promise<unknown>;
  verify: (
    ctx: ToolExecutionContext,
    parsedInput: Record<string, unknown>,
    output: unknown,
  ) => Promise<ToolVerificationResult>;
}

const isoDateTime = z.string().datetime({ offset: true }).or(z.string().datetime());

const emptyReadResult = z.object({
  count: z.number().int().min(0),
  items: z.array(z.record(z.string(), z.unknown())),
});

export function enforceApprovalPolicy(riskLevel: AgentRiskLevel, declared: boolean): boolean {
  if (riskLevel === "HIGH" || riskLevel === "CRITICAL_EXTERNAL") return true;
  return declared;
}

const RAW_TOOLS: RegisteredToolDefinition[] = [
  // ===========================================================================
  // READ TOOLS (LOW risk, VIEWER+)
  // ===========================================================================
  {
    name: "tasks.search",
    category: "read",
    description: "Search tasks in the authorized workspace by keyword or view.",
    minimumRole: "VIEWER",
    riskLevel: "LOW",
    requiresApproval: false,
    timeoutMs: MAX_TOOL_TIMEOUT_MS,
    idempotencyBehavior: "Read-only query; safe to retry.",
    inputSchema: z
      .object({
        query: z.string().trim().max(120).optional(),
        view: z.enum(["inbox", "today", "upcoming", "overdue", "completed", "all"]).default("all"),
        limit: z.number().int().min(1).max(20).default(10),
      })
      .strict(),
    outputSchema: emptyReadResult,
    async execute(ctx, raw) {
      const result = await listTasks({
        workspaceId: ctx.workspaceId,
        q: typeof raw.query === "string" && raw.query ? raw.query : undefined,
        view: (raw.view as "all") ?? "all",
        limit: typeof raw.limit === "number" ? raw.limit : 10,
      });
      return {
        count: result.items.length,
        items: result.items.map((t) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          priority: t.priority,
          dueAt: t.dueAt,
        })),
      };
    },
    async verify() {
      return { status: "NOT_APPLICABLE", note: "Read-only task search." };
    },
  },
  {
    name: "calendar.list",
    category: "read",
    description: "List calendar events in a bounded UTC date range (max 31 days).",
    minimumRole: "VIEWER",
    riskLevel: "LOW",
    requiresApproval: false,
    timeoutMs: MAX_TOOL_TIMEOUT_MS,
    idempotencyBehavior: "Read-only query; safe to retry.",
    inputSchema: z
      .object({
        from: isoDateTime.optional(),
        to: isoDateTime.optional(),
        timezone: z.string().trim().min(1).max(64).default("UTC"),
      })
      .strict(),
    outputSchema: z.object({
      count: z.number().int().min(0),
      conflictCount: z.number().int().min(0),
      items: z.array(z.record(z.string(), z.unknown())),
    }),
    async execute(ctx, raw) {
      const now = new Date();
      const from = typeof raw.from === "string" ? new Date(raw.from) : now;
      const maxTo = new Date(from.getTime() + 31 * 24 * 60 * 60 * 1000);
      const requestedTo =
        typeof raw.to === "string"
          ? new Date(raw.to)
          : new Date(from.getTime() + 7 * 24 * 60 * 60 * 1000);
      const to = requestedTo > maxTo ? maxTo : requestedTo;
      if (to <= from) {
        throw new AppError("VALIDATION_ERROR", "End date must be after start date.", 400);
      }
      const res = await listCalendarOccurrences({
        workspaceId: ctx.workspaceId,
        from,
        to,
        timezone: typeof raw.timezone === "string" ? raw.timezone : "UTC",
      });
      return {
        count: res.occurrences.length,
        conflictCount: res.conflictCount,
        items: res.occurrences.slice(0, 20).map((o) => ({
          eventId: o.eventId,
          title: o.title,
          startAt: o.startAt,
          endAt: o.endAt,
          timezone: o.timezone,
        })),
      };
    },
    async verify() {
      return { status: "NOT_APPLICABLE", note: "Read-only calendar lookup." };
    },
  },
  {
    name: "notes.search",
    category: "read",
    description: "Search notes in the authorized workspace by keyword.",
    minimumRole: "VIEWER",
    riskLevel: "LOW",
    requiresApproval: false,
    timeoutMs: MAX_TOOL_TIMEOUT_MS,
    idempotencyBehavior: "Read-only query; safe to retry.",
    inputSchema: z
      .object({
        query: z.string().trim().max(120).optional(),
        limit: z.number().int().min(1).max(20).default(10),
      })
      .strict(),
    outputSchema: emptyReadResult,
    async execute(ctx, raw) {
      const notes = await listNotes({
        workspaceId: ctx.workspaceId,
        q: typeof raw.query === "string" && raw.query ? raw.query : undefined,
        limit: typeof raw.limit === "number" ? raw.limit : 10,
      });
      return {
        count: notes.length,
        items: notes.map((n) => ({
          id: n.id,
          title: n.title,
          isPinned: n.isPinned,
          updatedAt: n.updatedAt,
        })),
      };
    },
    async verify() {
      return { status: "NOT_APPLICABLE", note: "Read-only note search." };
    },
  },
  {
    name: "finance.summary",
    category: "read",
    description: "Summarize your private recorded income, expenses, budgets, and renewals.",
    minimumRole: "VIEWER",
    riskLevel: "LOW",
    requiresApproval: false,
    timeoutMs: MAX_TOOL_TIMEOUT_MS,
    idempotencyBehavior: "Read-only private query; scoped strictly to ownerUserId.",
    inputSchema: z
      .object({
        month: z
          .string()
          .regex(/^\d{4}-\d{2}$/, "Use YYYY-MM format.")
          .optional(),
      })
      .strict(),
    outputSchema: z.object({
      month: z.string(),
      currencySummaries: z.array(z.record(z.string(), z.unknown())),
      budgetAlertCount: z.number().int().min(0),
      upcomingRenewalCount: z.number().int().min(0),
      balanceDisclaimer: z.string(),
    }),
    async execute(ctx, raw) {
      const summary = await getFinanceSummary({
        workspaceId: ctx.workspaceId,
        ownerUserId: ctx.userId,
        month: typeof raw.month === "string" ? raw.month : undefined,
      });
      return {
        month: summary.month,
        currencySummaries: summary.currencySummaries.map((c) => ({ ...c })),
        budgetAlertCount: summary.budgetAlerts.length,
        upcomingRenewalCount: summary.upcomingRenewals.length,
        balanceDisclaimer: summary.balanceDisclaimer,
      };
    },
    async verify() {
      return { status: "NOT_APPLICABLE", note: "Read-only private finance summary." };
    },
  },
  {
    name: "documents.search",
    category: "read",
    description: "List or search your private uploaded documents by filename or extracted text.",
    minimumRole: "VIEWER",
    riskLevel: "LOW",
    requiresApproval: false,
    timeoutMs: MAX_TOOL_TIMEOUT_MS,
    idempotencyBehavior: "Read-only private query; scoped strictly to ownerUserId.",
    inputSchema: z
      .object({
        query: z.string().trim().max(120).optional(),
      })
      .strict(),
    outputSchema: emptyReadResult,
    async execute(ctx, raw) {
      const docs = await listDocuments({
        workspaceId: ctx.workspaceId,
        ownerUserId: ctx.userId,
        q: typeof raw.query === "string" && raw.query ? raw.query : undefined,
      });
      return {
        count: docs.length,
        items: docs.slice(0, 15).map((d) => ({
          id: d.id,
          originalName: d.originalName,
          mimeType: d.mimeType,
          sizeBytes: d.sizeBytes,
          extractedTextStatus: d.extractedTextStatus,
        })),
      };
    },
    async verify() {
      return { status: "NOT_APPLICABLE", note: "Read-only private document search." };
    },
  },

  // ===========================================================================
  // LOW-RISK WRITE TOOLS (LOW risk, MEMBER+)
  // ===========================================================================
  {
    name: "tasks.create",
    category: "low_risk_write",
    description: "Create a new task inside the authorized workspace and verify persistence.",
    minimumRole: "MEMBER",
    riskLevel: "LOW",
    requiresApproval: false,
    timeoutMs: MAX_TOOL_TIMEOUT_MS,
    idempotencyBehavior: "Step idempotency guard prevents duplicate task creation on retry.",
    inputSchema: z
      .object({
        title: z.string().trim().min(1).max(200),
        description: z.string().trim().max(2000).nullable().optional(),
        priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
        status: z.enum(["INBOX", "TODO", "IN_PROGRESS"]).default("TODO"),
        dueAt: isoDateTime.nullable().optional(),
      })
      .strict(),
    outputSchema: z.object({
      id: z.string(),
      title: z.string(),
      status: z.string(),
      priority: z.string(),
      href: z.string(),
    }),
    async execute(ctx, raw) {
      const created = await createTask(
        ctx.workspaceId,
        ctx.userId,
        {
          title: String(raw.title),
          description: typeof raw.description === "string" ? raw.description : null,
          priority: (raw.priority as "MEDIUM") ?? "MEDIUM",
          status: (raw.status as "TODO") ?? "TODO",
          dueAt: typeof raw.dueAt === "string" ? raw.dueAt : null,
          timezone: "UTC",
        },
        ctx.requestId,
      );
      return {
        id: created.id,
        title: created.title,
        status: created.status,
        priority: created.priority,
        href: "/tasks",
      };
    },
    async verify(ctx, raw, output) {
      const out = output as { id?: string };
      if (!out?.id) {
        return { status: "FAILED", note: "Created task ID missing from tool output." };
      }
      try {
        const fetched = await getTaskById(ctx.workspaceId, out.id);
        const matches =
          fetched.workspaceId === ctx.workspaceId && fetched.title === String(raw.title);
        return matches
          ? {
              status: "VERIFIED",
              note: `Confirmed persisted task "${fetched.title}" (${fetched.id}).`,
            }
          : { status: "FAILED", note: "Persisted task did not match requested title/workspace." };
      } catch {
        return { status: "FAILED", note: "Could not re-fetch created task after execution." };
      }
    },
  },
  {
    name: "notes.create",
    category: "low_risk_write",
    description: "Create a structured note in the authorized workspace and verify persistence.",
    minimumRole: "MEMBER",
    riskLevel: "LOW",
    requiresApproval: false,
    timeoutMs: MAX_TOOL_TIMEOUT_MS,
    idempotencyBehavior: "Step idempotency guard prevents duplicate note creation on retry.",
    inputSchema: z
      .object({
        title: z.string().trim().min(1).max(200),
        body: z.string().trim().max(8000).default(""),
      })
      .strict(),
    outputSchema: z.object({
      id: z.string(),
      title: z.string(),
      href: z.string(),
    }),
    async execute(ctx, raw) {
      const text = typeof raw.body === "string" ? raw.body : "";
      const created = await createNote(ctx.workspaceId, ctx.userId, {
        title: String(raw.title),
        isPinned: false,
        content: {
          version: 1,
          blocks: [
            {
              id: "blk-agent-1",
              type: "paragraph",
              text,
            },
          ],
        },
      });
      return { id: created.id, title: created.title, href: "/knowledge" };
    },
    async verify(ctx, raw, output) {
      const out = output as { id?: string };
      if (!out?.id) return { status: "FAILED", note: "Created note ID missing." };
      try {
        const fetched = await getNoteById(ctx.workspaceId, out.id);
        return fetched.title === String(raw.title)
          ? {
              status: "VERIFIED",
              note: `Confirmed persisted note "${fetched.title}" (${fetched.id}).`,
            }
          : { status: "FAILED", note: "Persisted note title mismatch." };
      } catch {
        return { status: "FAILED", note: "Could not re-fetch created note after execution." };
      }
    },
  },
  {
    name: "calendar.create_event",
    category: "low_risk_write",
    description: "Create a calendar event with explicit UTC/IANA timezone and verify persistence.",
    minimumRole: "MEMBER",
    riskLevel: "LOW",
    requiresApproval: false,
    timeoutMs: MAX_TOOL_TIMEOUT_MS,
    idempotencyBehavior: "Step idempotency guard prevents duplicate event creation on retry.",
    inputSchema: z
      .object({
        title: z.string().trim().min(1).max(200),
        startAt: isoDateTime,
        endAt: isoDateTime,
        timezone: z.string().trim().min(1).max(64).default("UTC"),
        description: z.string().trim().max(2000).nullable().optional(),
      })
      .strict()
      .refine((v) => Date.parse(v.endAt) > Date.parse(v.startAt), {
        message: "Event end time must be after start time.",
      }),
    outputSchema: z.object({
      id: z.string(),
      title: z.string(),
      startAt: z.string(),
      endAt: z.string(),
      timezone: z.string(),
      href: z.string(),
    }),
    async execute(ctx, raw) {
      const created = await createEvent(ctx.workspaceId, ctx.userId, {
        title: String(raw.title),
        startAt: String(raw.startAt),
        endAt: String(raw.endAt),
        timezone: typeof raw.timezone === "string" ? raw.timezone : "UTC",
        description: typeof raw.description === "string" ? raw.description : null,
        isAllDay: false,
        status: "CONFIRMED",
      });
      return {
        id: created.id,
        title: created.title,
        startAt: created.startAt,
        endAt: created.endAt,
        timezone: created.timezone,
        href: "/schedule",
      };
    },
    async verify(ctx, raw, output) {
      const out = output as { id?: string };
      if (!out?.id) return { status: "FAILED", note: "Created event ID missing." };
      try {
        const fetched = await getEventById(ctx.workspaceId, out.id);
        const ok =
          fetched.title === String(raw.title) &&
          fetched.timezone === (typeof raw.timezone === "string" ? raw.timezone : "UTC");
        return ok
          ? {
              status: "VERIFIED",
              note: `Confirmed calendar event "${fetched.title}" (${fetched.timezone}).`,
            }
          : { status: "FAILED", note: "Persisted event metadata mismatch." };
      } catch {
        return { status: "FAILED", note: "Could not re-fetch created calendar event." };
      }
    },
  },
  {
    name: "reminders.create",
    category: "low_risk_write",
    description: "Create an idempotent in-app reminder and verify persistence.",
    minimumRole: "MEMBER",
    riskLevel: "LOW",
    requiresApproval: false,
    timeoutMs: MAX_TOOL_TIMEOUT_MS,
    idempotencyBehavior: "Database unique idempotencyKey prevents duplicate reminders.",
    inputSchema: z
      .object({
        title: z.string().trim().min(1).max(180),
        dueAt: isoDateTime,
        timezone: z.string().trim().min(1).max(64).default("UTC"),
        body: z.string().trim().max(500).nullable().optional(),
      })
      .strict(),
    outputSchema: z.object({
      id: z.string(),
      title: z.string(),
      dueAt: z.string(),
      href: z.string(),
    }),
    async execute(ctx, raw) {
      const created = await createReminder(ctx.workspaceId, ctx.userId, {
        title: String(raw.title),
        dueAt: String(raw.dueAt),
        timezone: typeof raw.timezone === "string" ? raw.timezone : "UTC",
        body: typeof raw.body === "string" ? raw.body : null,
        channels: ["in_app"],
        idempotencyKey: `agent:${ctx.idempotencyKey}`,
      });
      return { id: created.id, title: created.title, dueAt: created.dueAt, href: "/schedule" };
    },
    async verify(ctx, raw, output) {
      const out = output as { id?: string };
      if (!out?.id) return { status: "FAILED", note: "Created reminder ID missing." };
      const fetched = await db.reminder.findFirst({
        where: { id: out.id, workspaceId: ctx.workspaceId, userId: ctx.userId },
        select: { id: true, title: true },
      });
      return fetched && fetched.title === String(raw.title)
        ? { status: "VERIFIED", note: `Confirmed reminder "${fetched.title}" (${fetched.id}).` }
        : { status: "FAILED", note: "Could not verify persisted reminder." };
    },
  },

  // ===========================================================================
  // SENSITIVE / HIGH-RISK WRITE TOOLS (ALWAYS REQUIRE HASH-BOUND APPROVAL)
  // ===========================================================================
  {
    name: "documents.delete",
    category: "sensitive_write",
    description:
      "Permanently delete a private document, its stored file bytes, and extracted chunks.",
    minimumRole: "MEMBER",
    riskLevel: "HIGH",
    requiresApproval: true,
    timeoutMs: MAX_TOOL_TIMEOUT_MS,
    idempotencyBehavior: "Irreversible delete; requires exact hash-bound human approval.",
    inputSchema: z
      .object({
        documentId: z.string().trim().min(1),
        documentName: z.string().trim().max(240).optional(),
      })
      .strict(),
    outputSchema: z.object({
      deleted: z.boolean(),
      documentId: z.string(),
    }),
    describeApproval(raw, workspaceId) {
      const docId = String(raw.documentId);
      const label =
        typeof raw.documentName === "string" && raw.documentName
          ? `${raw.documentName} (${docId})`
          : docId;
      return {
        summary: `Permanently delete document: ${label}`,
        destination: `Workspace ${workspaceId} · Private Documents`,
        affectedData:
          "Document record, stored binary file on disk/object storage, extracted chunks, and receipt proposals.",
        estimatedCost: null,
        riskExplanation:
          "Irreversible deletion. Removed file bytes and chunks cannot be restored automatically.",
      };
    },
    async execute(ctx, raw) {
      const documentId = String(raw.documentId);
      await getDocumentById(ctx.workspaceId, ctx.userId, documentId);
      const res = await deleteDocument(ctx.workspaceId, ctx.userId, documentId, ctx.requestId);
      return { deleted: Boolean(res.deleted), documentId };
    },
    async verify(ctx, raw) {
      const documentId = String(raw.documentId);
      const stillThere = await db.document.findFirst({
        where: { id: documentId, workspaceId: ctx.workspaceId, ownerUserId: ctx.userId },
        select: { id: true },
      });
      return stillThere === null
        ? { status: "VERIFIED", note: `Confirmed document ${documentId} is no longer stored.` }
        : { status: "FAILED", note: `Document ${documentId} still exists after deletion attempt.` };
    },
  },
  {
    name: "finance.create_transaction",
    category: "sensitive_write",
    description: "Record a new manual income, expense, or transfer entry in your private ledger.",
    minimumRole: "MEMBER",
    riskLevel: "HIGH",
    requiresApproval: true,
    timeoutMs: MAX_TOOL_TIMEOUT_MS,
    idempotencyBehavior: "Requires exact hash-bound approval before mutating financial ledger.",
    inputSchema: z
      .object({
        type: transactionTypeSchema,
        amount: positiveMoneySchema,
        currency: currencySchema.default("USD"),
        merchant: z.string().trim().max(120).nullable().optional(),
        description: z.string().trim().max(500).nullable().optional(),
        occurredAt: z
          .string()
          .datetime({ offset: true })
          .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
      })
      .strict(),
    outputSchema: z.object({
      id: z.string(),
      type: z.string(),
      amount: z.string(),
      currency: z.string(),
      href: z.string(),
    }),
    describeApproval(raw, workspaceId) {
      const merchant =
        typeof raw.merchant === "string" && raw.merchant ? ` at ${raw.merchant}` : "";
      const amount = `${String(raw.amount)} ${String(raw.currency ?? "USD")}`;
      return {
        summary: `Record ${String(raw.type)} transaction of ${amount}${merchant}`,
        destination: `Workspace ${workspaceId} · Private Finance Ledger`,
        affectedData: "Adds a recorded financial ledger entry (does not move real bank funds).",
        estimatedCost: null,
        riskExplanation:
          "Modifies financial records and affects budget/analytics calculations. Requires explicit review of amount, currency, and type.",
      };
    },
    async execute(ctx, raw) {
      const created = await createTransaction(ctx.workspaceId, ctx.userId, {
        type: raw.type as "INCOME" | "EXPENSE" | "TRANSFER",
        amount: String(raw.amount),
        currency: String(raw.currency ?? "USD"),
        merchant: typeof raw.merchant === "string" ? raw.merchant : null,
        description: typeof raw.description === "string" ? raw.description : null,
        occurredAt: String(raw.occurredAt),
        source: "MANUAL",
      });
      return {
        id: created.id,
        type: created.type,
        amount: created.amount,
        currency: created.currency,
        href: "/finance",
      };
    },
    async verify(ctx, raw, output) {
      const out = output as { id?: string };
      if (!out?.id) return { status: "FAILED", note: "Created transaction ID missing." };
      try {
        const fetched = await getTransactionById(ctx.workspaceId, ctx.userId, out.id);
        const expectedCur = String(raw.currency ?? "USD").toUpperCase();
        const ok = fetched.currency === expectedCur && fetched.type === String(raw.type);
        return ok
          ? {
              status: "VERIFIED",
              note: `Confirmed ${fetched.type} entry of ${fetched.amount} ${fetched.currency} (${fetched.id}).`,
            }
          : { status: "FAILED", note: "Persisted transaction fields mismatched." };
      } catch {
        return { status: "FAILED", note: "Could not re-fetch created transaction." };
      }
    },
  },
  {
    name: "finance.update_transaction",
    category: "sensitive_write",
    description: "Update an existing private financial transaction after explicit approval.",
    minimumRole: "MEMBER",
    riskLevel: "HIGH",
    requiresApproval: true,
    timeoutMs: MAX_TOOL_TIMEOUT_MS,
    idempotencyBehavior: "Requires exact hash-bound approval before altering financial record.",
    inputSchema: z
      .object({
        transactionId: z.string().trim().min(1),
        amount: positiveMoneySchema.optional(),
        merchant: z.string().trim().max(120).nullable().optional(),
        description: z.string().trim().max(500).nullable().optional(),
      })
      .strict(),
    outputSchema: z.object({
      id: z.string(),
      amount: z.string(),
      currency: z.string(),
      merchant: z.string().nullable(),
      href: z.string(),
    }),
    describeApproval(raw, workspaceId) {
      const changes = [
        raw.amount ? `amount=${String(raw.amount)}` : null,
        raw.merchant !== undefined ? `merchant=${String(raw.merchant ?? "")}` : null,
        raw.description !== undefined ? `description=${String(raw.description ?? "")}` : null,
      ]
        .filter(Boolean)
        .join(", ");
      return {
        summary: `Update financial transaction ${String(raw.transactionId)} (${changes || "fields"})`,
        destination: `Workspace ${workspaceId} · Private Finance Ledger`,
        affectedData: "Overwrites fields on an existing recorded ledger transaction.",
        estimatedCost: null,
        riskExplanation:
          "Alters recorded financial history and recalculates linked budgets and totals.",
      };
    },
    async execute(ctx, raw) {
      const txId = String(raw.transactionId);
      const updated = await updateTransaction(ctx.workspaceId, ctx.userId, txId, {
        amount: typeof raw.amount === "string" ? raw.amount : undefined,
        merchant: raw.merchant === undefined ? undefined : (raw.merchant as string | null),
        description: raw.description === undefined ? undefined : (raw.description as string | null),
      });
      return {
        id: updated.id,
        amount: updated.amount,
        currency: updated.currency,
        merchant: updated.merchant,
        href: "/finance",
      };
    },
    async verify(ctx, raw, output) {
      const out = output as { id?: string };
      if (!out?.id) return { status: "FAILED", note: "Updated transaction ID missing." };
      try {
        const fetched = await getTransactionById(ctx.workspaceId, ctx.userId, out.id);
        return {
          status: "VERIFIED",
          note: `Confirmed updated transaction ${fetched.id} (${fetched.amount} ${fetched.currency}).`,
        };
      } catch {
        return { status: "FAILED", note: "Could not re-fetch updated transaction." };
      }
    },
  },
];

export const TOOL_REGISTRY: ReadonlyMap<string, RegisteredToolDefinition> = new Map(
  RAW_TOOLS.map((tool) => [
    tool.name,
    {
      ...tool,
      requiresApproval: enforceApprovalPolicy(tool.riskLevel, tool.requiresApproval),
    },
  ]),
);

export function getToolDefinition(name: string): RegisteredToolDefinition | null {
  return TOOL_REGISTRY.get(name) ?? null;
}

export function listPublicToolCatalog() {
  return RAW_TOOLS.map((tool) => ({
    name: tool.name,
    category: tool.category,
    description: tool.description,
    minimumRole: tool.minimumRole,
    riskLevel: tool.riskLevel,
    requiresApproval: enforceApprovalPolicy(tool.riskLevel, tool.requiresApproval),
    timeoutMs: tool.timeoutMs,
    idempotencyBehavior: tool.idempotencyBehavior,
  }));
}

export function highestRiskLevel(levels: AgentRiskLevel[]): AgentRiskLevel {
  const rank: Record<AgentRiskLevel, number> = {
    LOW: 0,
    MODERATE: 1,
    HIGH: 2,
    CRITICAL_EXTERNAL: 3,
  };
  let best: AgentRiskLevel = "LOW";
  for (const level of levels) {
    if (rank[level] > rank[best]) best = level;
  }
  return best;
}
