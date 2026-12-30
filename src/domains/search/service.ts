import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { buildSearchSnippet, scoreSearchMatch } from "./logic";
import {
  SEARCH_ENTITY_TYPES,
  SEARCH_TYPE_META,
  type SearchEntityType,
  type SearchResultItem,
} from "./schemas";

const CANDIDATE_LIMIT_PER_DOMAIN = 60;

export interface UniversalSearchInput {
  workspaceId: string;
  userId: string;
  query: string;
  types?: SearchEntityType[];
  from?: Date;
  to?: Date;
  folderId?: string;
  category?: string;
  limit?: number;
}

function inDateRange(date: Date, from?: Date, to?: Date): boolean {
  const t = date.getTime();
  if (from && t < from.getTime()) return false;
  if (to && t > to.getTime()) return false;
  return true;
}

/**
 * Executes pre-display access-filtered universal search across all active Release A & B1–B2 entities.
 * Private-by-default entities (Reminder, Transaction, Subscription, Document) ALWAYS enforce ownerUserId/userId.
 */
export async function searchWorkspace(input: UniversalSearchInput): Promise<{
  query: string;
  results: SearchResultItem[];
  countsByType: Partial<Record<SearchEntityType, number>>;
}> {
  const query = input.query.trim();
  const limit = Math.min(Math.max(input.limit ?? 40, 1), 100);
  const enabledTypes = new Set<SearchEntityType>(
    input.types && input.types.length > 0 ? input.types : SEARCH_ENTITY_TYPES,
  );
  const categoryFilter = input.category?.trim().toLowerCase() || "";

  // When folderId filter is supplied, restrict results strictly to folder-bearing entities (note/document)
  const restrictToFolders = Boolean(input.folderId);

  const shouldSearch = (type: SearchEntityType) => {
    if (!enabledTypes.has(type)) return false;
    if (restrictToFolders && type !== "note" && type !== "document") return false;
    return true;
  };

  const [
    tasks,
    goals,
    habits,
    events,
    reminders,
    transactions,
    subscriptions,
    notes,
    documents,
    conversations,
    memories,
  ] = await Promise.all([
    shouldSearch("task")
      ? db.task.findMany({
          where: { workspaceId: input.workspaceId, archivedAt: null },
          select: {
            id: true,
            title: true,
            description: true,
            status: true,
            priority: true,
            dueAt: true,
            createdAt: true,
          },
          orderBy: { updatedAt: "desc" },
          take: CANDIDATE_LIMIT_PER_DOMAIN,
        })
      : Promise.resolve([]),
    shouldSearch("goal")
      ? db.goal.findMany({
          where: { workspaceId: input.workspaceId },
          select: {
            id: true,
            title: true,
            description: true,
            category: true,
            status: true,
            targetDate: true,
            createdAt: true,
          },
          orderBy: { updatedAt: "desc" },
          take: CANDIDATE_LIMIT_PER_DOMAIN,
        })
      : Promise.resolve([]),
    shouldSearch("habit")
      ? db.habit.findMany({
          where: { workspaceId: input.workspaceId, archivedAt: null },
          select: { id: true, title: true, description: true, createdAt: true },
          orderBy: { updatedAt: "desc" },
          take: CANDIDATE_LIMIT_PER_DOMAIN,
        })
      : Promise.resolve([]),
    shouldSearch("event")
      ? db.calendarEvent.findMany({
          where: { workspaceId: input.workspaceId },
          select: {
            id: true,
            title: true,
            description: true,
            location: true,
            category: true,
            startAt: true,
          },
          orderBy: { startAt: "desc" },
          take: CANDIDATE_LIMIT_PER_DOMAIN,
        })
      : Promise.resolve([]),
    shouldSearch("reminder")
      ? db.reminder.findMany({
          where: { workspaceId: input.workspaceId, userId: input.userId },
          select: { id: true, title: true, body: true, dueAt: true, status: true },
          orderBy: { dueAt: "desc" },
          take: CANDIDATE_LIMIT_PER_DOMAIN,
        })
      : Promise.resolve([]),
    shouldSearch("transaction")
      ? db.transaction.findMany({
          where: { workspaceId: input.workspaceId, ownerUserId: input.userId },
          include: { category: { select: { name: true } } },
          orderBy: { occurredAt: "desc" },
          take: CANDIDATE_LIMIT_PER_DOMAIN,
        })
      : Promise.resolve([]),
    shouldSearch("subscription")
      ? db.subscription.findMany({
          where: { workspaceId: input.workspaceId, ownerUserId: input.userId },
          include: { category: { select: { name: true } } },
          orderBy: { nextBillingAt: "asc" },
          take: CANDIDATE_LIMIT_PER_DOMAIN,
        })
      : Promise.resolve([]),
    shouldSearch("note")
      ? db.note.findMany({
          where: {
            workspaceId: input.workspaceId,
            archivedAt: null,
            ...(input.folderId ? { folderId: input.folderId } : {}),
          },
          select: {
            id: true,
            title: true,
            plainTextIndex: true,
            updatedAt: true,
          },
          orderBy: { updatedAt: "desc" },
          take: CANDIDATE_LIMIT_PER_DOMAIN,
        })
      : Promise.resolve([]),
    shouldSearch("document")
      ? db.document.findMany({
          where: {
            workspaceId: input.workspaceId,
            ownerUserId: input.userId,
            ...(input.folderId ? { folderId: input.folderId } : {}),
          },
          select: {
            id: true,
            originalName: true,
            mimeType: true,
            extractedText: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: CANDIDATE_LIMIT_PER_DOMAIN,
        })
      : Promise.resolve([]),
    shouldSearch("conversation")
      ? db.aIConversation.findMany({
          where: {
            workspaceId: input.workspaceId,
            userId: input.userId,
            status: "ACTIVE",
          },
          select: { id: true, title: true, updatedAt: true },
          orderBy: { updatedAt: "desc" },
          take: CANDIDATE_LIMIT_PER_DOMAIN,
        })
      : Promise.resolve([]),
    shouldSearch("memory")
      ? db.memory.findMany({
          where: {
            userId: input.userId,
            status: "ACTIVE",
            OR: [{ workspaceId: input.workspaceId }, { workspaceId: null }],
          },
          select: { id: true, type: true, content: true, updatedAt: true },
          orderBy: { updatedAt: "desc" },
          take: CANDIDATE_LIMIT_PER_DOMAIN,
        })
      : Promise.resolve([]),
  ]);

  const candidates: SearchResultItem[] = [];

  const pushIfMatch = (
    type: SearchEntityType,
    id: string,
    title: string,
    body: string,
    date: Date,
    cat?: string | null,
  ) => {
    if (!inDateRange(date, input.from, input.to)) return;
    if (categoryFilter && !(cat ?? "").toLowerCase().includes(categoryFilter)) return;
    const score = scoreSearchMatch(query, title, body);
    if (score <= 0) return;
    candidates.push({
      id,
      type,
      title,
      snippet: buildSearchSnippet(body || title, query),
      date: date.toISOString(),
      source: SEARCH_TYPE_META[type].source,
      href: SEARCH_TYPE_META[type].href,
      score,
    });
  };

  for (const t of tasks) {
    pushIfMatch(
      "task",
      t.id,
      t.title,
      `${t.description ?? ""} ${t.status} ${t.priority}`.trim(),
      t.dueAt ?? t.createdAt,
    );
  }
  for (const g of goals) {
    pushIfMatch(
      "goal",
      g.id,
      g.title,
      `${g.description ?? ""} ${g.category ?? ""} ${g.status}`.trim(),
      g.targetDate ?? g.createdAt,
      g.category,
    );
  }
  for (const h of habits) {
    pushIfMatch("habit", h.id, h.title, h.description ?? "", h.createdAt);
  }
  for (const e of events) {
    pushIfMatch(
      "event",
      e.id,
      e.title,
      `${e.description ?? ""} ${e.location ?? ""} ${e.category ?? ""}`.trim(),
      e.startAt,
      e.category,
    );
  }
  for (const r of reminders) {
    pushIfMatch("reminder", r.id, r.title, `${r.body ?? ""} ${r.status}`.trim(), r.dueAt);
  }
  for (const tx of transactions) {
    const label = tx.merchant || tx.description || `${tx.type} transaction`;
    const body =
      `${tx.type} ${formatMoney(tx.amount.toString(), tx.currency)} ${tx.category?.name ?? ""} ${tx.description ?? ""}`.trim();
    pushIfMatch("transaction", tx.id, label, body, tx.occurredAt, tx.category?.name);
  }
  for (const sub of subscriptions) {
    const body =
      `${formatMoney(sub.amount.toString(), sub.currency)} ${sub.billingFrequency} ${sub.category?.name ?? ""} ${sub.notes ?? ""}`.trim();
    pushIfMatch("subscription", sub.id, sub.name, body, sub.nextBillingAt, sub.category?.name);
  }
  for (const n of notes) {
    pushIfMatch("note", n.id, n.title, n.plainTextIndex, n.updatedAt);
  }
  for (const d of documents) {
    pushIfMatch(
      "document",
      d.id,
      d.originalName,
      `${d.mimeType} ${d.extractedText ?? ""}`.trim(),
      d.createdAt,
    );
  }
  for (const c of conversations) {
    pushIfMatch("conversation", c.id, c.title, "", c.updatedAt);
  }
  for (const m of memories) {
    pushIfMatch("memory", m.id, `Memory (${m.type})`, m.content, m.updatedAt);
  }

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.date.localeCompare(a.date);
  });

  const countsByType: Partial<Record<SearchEntityType, number>> = {};
  for (const c of candidates) {
    countsByType[c.type] = (countsByType[c.type] ?? 0) + 1;
  }

  return {
    query,
    results: candidates.slice(0, limit),
    countsByType,
  };
}
