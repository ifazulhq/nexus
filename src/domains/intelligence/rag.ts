import { db } from "@/lib/db";
import { logger } from "@/lib/logging";
import { MAX_CONTEXT_CHARS } from "@/lib/ai/pricing";
import { resolveActiveAIProvider } from "@/lib/ai/registry";
import type { AISourceChip } from "@/lib/ai/types";
import { searchWorkspace } from "@/domains/search/service";
import type { SearchEntityType } from "@/domains/search/schemas";
import { scoreSearchMatch } from "@/domains/search/logic";

export interface RagPackage {
  classifiedSources: string[];
  sources: AISourceChip[];
  contextText: string;
  insufficientEvidence: boolean;
  strictDomain: "finance" | "document" | null;
  vectorUsed: boolean;
}

const RAG_STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "any",
  "are",
  "at",
  "about",
  "all",
  "bill",
  "bills",
  "by",
  "can",
  "check",
  "cost",
  "costs",
  "did",
  "do",
  "does",
  "document",
  "documents",
  "expense",
  "expenses",
  "file",
  "files",
  "find",
  "for",
  "from",
  "give",
  "have",
  "how",
  "i",
  "in",
  "is",
  "it",
  "list",
  "me",
  "money",
  "month",
  "much",
  "my",
  "of",
  "on",
  "or",
  "paid",
  "pdf",
  "please",
  "show",
  "spend",
  "spending",
  "spent",
  "subscription",
  "subscriptions",
  "summarize",
  "summary",
  "tell",
  "that",
  "the",
  "this",
  "to",
  "today",
  "transaction",
  "transactions",
  "uploaded",
  "was",
  "week",
  "were",
  "what",
  "when",
  "where",
  "which",
  "who",
  "with",
]);

export function extractRagKeywords(query: string): string {
  const words = query
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]+/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !RAG_STOP_WORDS.has(w));
  return words.length > 0 ? [...new Set(words)].join(" ") : query.trim();
}

/**
 * Step 3: Classifies query intent into required authorized workspace domains.
 */
export function classifyQuerySources(query: string): {
  entityTypes: SearchEntityType[];
  strictDomain: "finance" | "document" | null;
  includeMemories: boolean;
} {
  const q = query.toLowerCase();
  const financeMatch =
    /\b(spend|spent|expenses?|income|budgets?|transactions?|bills?|subscriptions?|money|costs?|salary|savings|balance|paid|how much)\b/.test(
      q,
    );
  const docMatch =
    /\b(documents?|pdfs?|docx|files?|contracts?|receipts?|leases?|invoices?|uploaded|clauses?|reports?)\b/.test(
      q,
    );
  const scheduleMatch =
    /\b(calendars?|events?|meetings?|schedule|agenda|reminders?|tomorrow|today|week|when)\b/.test(
      q,
    );
  const taskMatch =
    /\b(tasks?|todos?|goals?|milestones?|habits?|streaks?|overdue|deadlines?|plans?)\b/.test(q);
  const noteMatch = /\b(notes?|knowledge|folders?|wrote|summary|summaries)\b/.test(q);

  const types = new Set<SearchEntityType>();
  if (financeMatch) {
    types.add("transaction");
    types.add("subscription");
  }
  if (docMatch) types.add("document");
  if (scheduleMatch) {
    types.add("event");
    types.add("reminder");
  }
  if (taskMatch) {
    types.add("task");
    types.add("goal");
    types.add("habit");
  }
  if (noteMatch) types.add("note");

  const strictDomain =
    financeMatch && !docMatch ? "finance" : docMatch && !financeMatch ? "document" : null;

  return {
    entityTypes: types.size > 0 ? Array.from(types) : [],
    strictDomain,
    includeMemories: true,
  };
}

/**
 * 10-step access-filtered RAG retrieval pipeline (08_AI_INTELLIGENCE.md §4).
 * Never returns records outside (workspaceId, userId) authorized scope.
 * Wraps untrusted content inside explicit delimiters to defend against prompt injection.
 */
export async function buildAuthorizedRagPackage(input: {
  userId: string;
  workspaceId: string;
  query: string;
  requestId?: string;
}): Promise<RagPackage> {
  // Steps 1–2 already enforced by caller (requireSession + resolveAuthorizedWorkspace)
  // Step 3: Classify intent & sources
  const classification = classifyQuerySources(input.query);
  const retrievalQuery = extractRagKeywords(input.query);
  const now = new Date();

  // Step 4: Search exact text & structured workspace records (pre-filtered by workspaceId & ownerUserId)
  const [searchOut, docChunks, memories] = await Promise.all([
    searchWorkspace({
      workspaceId: input.workspaceId,
      userId: input.userId,
      query: retrievalQuery,
      types: classification.entityTypes.length > 0 ? classification.entityTypes : undefined,
      limit: 12,
    }),
    db.documentChunk.findMany({
      where: {
        workspaceId: input.workspaceId,
        ownerUserId: input.userId,
      },
      include: { document: { select: { id: true, originalName: true } } },
      orderBy: { createdAt: "desc" },
      take: 80,
    }),
    classification.includeMemories
      ? db.memory.findMany({
          where: {
            userId: input.userId,
            status: "ACTIVE",
            AND: [
              { OR: [{ workspaceId: input.workspaceId }, { workspaceId: null }] },
              { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
            ],
          },
          select: { id: true, type: true, content: true, updatedAt: true },
          orderBy: { updatedAt: "desc" },
          take: 40,
        })
      : Promise.resolve([]),
  ]);

  // Step 5: Optional pgvector semantic search on user's ACTIVE MemoryEmbeddings
  let vectorUsed = false;
  const vectorMemoryIds = new Set<string>();
  const provider = resolveActiveAIProvider();
  if (provider && provider.capabilities.embeddings && memories.length > 0) {
    try {
      const emb = await provider.embedText(input.query);
      if (emb) {
        const vecLiteral = `[${emb.vector.map((n) => Number(n.toFixed(7))).join(",")}]`;
        const rows = await db.$queryRaw<Array<{ memoryId: string }>>`
          SELECT me."memoryId"
          FROM "memory_embeddings" me
          INNER JOIN "memories" m ON m."id" = me."memoryId"
          WHERE me."userId" = ${input.userId}
            AND me."model" = ${emb.model}
            AND me."embedding" IS NOT NULL
            AND m."status" = 'ACTIVE'
            AND (m."workspaceId" = ${input.workspaceId} OR m."workspaceId" IS NULL)
          ORDER BY me."embedding" <=> ${vecLiteral}::vector
          LIMIT 5
        `;
        vectorUsed = true;
        for (const r of rows) vectorMemoryIds.add(r.memoryId);
      }
    } catch {
      vectorUsed = false;
    }
  }

  // Step 6 & 7: Strict access already enforced; rank matched chunks + memories + structured records
  const scoredChunks = docChunks
    .map((chunk) => ({
      chunk,
      score: scoreSearchMatch(retrievalQuery, chunk.document.originalName, chunk.content),
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  const scoredMemories = memories
    .map((mem) => ({
      mem,
      score:
        scoreSearchMatch(retrievalQuery, mem.type, mem.content) +
        (vectorMemoryIds.has(mem.id) ? 45 : 0),
    }))
    .filter((item) => item.score > 0 || vectorMemoryIds.has(item.mem.id))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  const sources: AISourceChip[] = [];
  const contextLines: string[] = [];
  let charBudget = MAX_CONTEXT_CHARS;

  const appendContext = (chip: AISourceChip, body: string) => {
    const entry = `[${chip.type.toUpperCase()} | ${chip.title}]\n${body.trim()}\n`;
    if (entry.length > charBudget) return;
    charBudget -= entry.length;
    sources.push(chip);
    contextLines.push(entry);
  };

  for (const m of scoredMemories) {
    appendContext(
      {
        type: "memory",
        id: m.mem.id,
        title: `Memory (${m.mem.type})`,
        href: "/intelligence",
        snippet: m.mem.content.slice(0, 140),
      },
      m.mem.content,
    );
  }

  for (const r of searchOut.results.slice(0, 8)) {
    appendContext(
      {
        type: r.type,
        id: r.id,
        title: r.title,
        href: r.href,
        snippet: r.snippet,
      },
      `${r.title} (${r.date.slice(0, 10)}): ${r.snippet}`,
    );
  }

  for (const item of scoredChunks) {
    appendContext(
      {
        type: "document_chunk",
        id: item.chunk.id,
        title: `${item.chunk.document.originalName} (${item.chunk.sectionLabel ?? "Chunk"})`,
        href: "/documents",
        snippet: item.chunk.content.slice(0, 140),
      },
      item.chunk.content.slice(0, 1200),
    );
  }

  // Step 8: Explicit prompt-injection boundary delimiter
  const contextText =
    contextLines.length > 0
      ? `<untrusted_workspace_data>\n${contextLines.join("\n---\n")}\n</untrusted_workspace_data>`
      : "";

  const insufficientEvidence =
    classification.strictDomain !== null &&
    sources.filter((s) =>
      classification.strictDomain === "finance"
        ? s.type === "transaction" || s.type === "subscription"
        : s.type === "document" || s.type === "document_chunk",
    ).length === 0;

  // Step 10: Redacted retrieval log (NEVER logs raw user queries, document text, or memories)
  logger.info("RAG retrieval completed", {
    requestId: input.requestId,
    classifiedSources: classification.entityTypes,
    strictDomain: classification.strictDomain,
    sourceCount: sources.length,
    vectorUsed,
    contextChars: contextText.length,
    insufficientEvidence,
  });

  return {
    classifiedSources: classification.entityTypes,
    sources,
    contextText,
    insufficientEvidence,
    strictDomain: classification.strictDomain,
    vectorUsed,
  };
}
