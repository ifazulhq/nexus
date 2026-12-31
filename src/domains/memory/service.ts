import type { MemoryStatus, MemoryType, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordAuditEvent } from "@/lib/audit";
import { estimateEmbeddingCostUsd } from "@/lib/ai/pricing";
import { resolveActiveAIProvider } from "@/lib/ai/registry";

const SENSITIVE_PATTERNS: ReadonlyArray<{ pattern: RegExp; reason: string }> = [
  {
    pattern:
      /\b(?:sk-[a-zA-Z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z._-]{20,}|ghp_[a-zA-Z0-9]{20,})\b/,
    reason: "API key or token",
  },
  { pattern: /\b\d{3}-\d{2}-\d{4}\b/, reason: "government ID / SSN format" },
  { pattern: /\b(?:\d[ -]*?){13,19}\b/, reason: "payment card number" },
  {
    pattern: /\b(?:my password is|passcode is|pin code is|seed phrase)\b/i,
    reason: "credential or secret phrase",
  },
];

export function detectSensitiveMemoryContent(content: string): string | null {
  for (const rule of SENSITIVE_PATTERNS) {
    if (rule.pattern.test(content)) return rule.reason;
  }
  return null;
}

function serializeVectorLiteral(vector: number[]): string {
  if (!Array.isArray(vector) || vector.length === 0) {
    throw new Error("Empty embedding vector");
  }
  const safe = vector.map((n) => {
    if (typeof n !== "number" || !Number.isFinite(n)) {
      throw new Error("Invalid embedding coordinate");
    }
    return Number(n.toFixed(7));
  });
  return `[${safe.join(",")}]`;
}

async function indexMemoryEmbedding(input: {
  memoryId: string;
  userId: string;
  workspaceId: string | null;
  content: string;
}): Promise<boolean> {
  const provider = resolveActiveAIProvider();
  if (!provider || !provider.capabilities.embeddings) return false;

  const emb = await provider.embedText(input.content);
  if (!emb) return false;

  const vecLiteral = serializeVectorLiteral(emb.vector);
  await db.memoryEmbedding.upsert({
    where: { memoryId: input.memoryId },
    update: {
      model: emb.model,
      dimensions: emb.dimensions,
      indexedAt: new Date(),
    },
    create: {
      memoryId: input.memoryId,
      userId: input.userId,
      workspaceId: input.workspaceId,
      model: emb.model,
      dimensions: emb.dimensions,
    },
  });

  // Parameterized pgvector write
  await db.$executeRaw`
    UPDATE "memory_embeddings"
    SET "embedding" = ${vecLiteral}::vector
    WHERE "memoryId" = ${input.memoryId} AND "userId" = ${input.userId}
  `;

  if (input.workspaceId) {
    await db.aIUsageRecord.create({
      data: {
        userId: input.userId,
        workspaceId: input.workspaceId,
        provider: provider.id,
        model: emb.model,
        operation: "embedding",
        promptTokens: emb.tokenEstimate,
        completionTokens: 0,
        totalTokens: emb.tokenEstimate,
        estimatedCostUsd: estimateEmbeddingCostUsd(provider.id, emb.tokenEstimate),
      },
    });
  }

  return true;
}

function serializeMemory(m: {
  id: string;
  workspaceId: string | null;
  type: MemoryType;
  content: string;
  sourceRef: string | null;
  confidence: number | null;
  status: MemoryStatus;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  embedding?: { id: string; model: string; dimensions: number } | null;
}) {
  return {
    id: m.id,
    workspaceId: m.workspaceId,
    type: m.type,
    content: m.content,
    sourceRef: m.sourceRef,
    confidence: m.confidence,
    status: m.status,
    hasEmbedding: Boolean(m.embedding),
    embeddingModel: m.embedding?.model ?? null,
    expiresAt: m.expiresAt ? m.expiresAt.toISOString() : null,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}

export async function listMemories(input: {
  userId: string;
  workspaceId?: string;
  status?: MemoryStatus;
  type?: MemoryType;
  q?: string;
}) {
  const where: Prisma.MemoryWhereInput = {
    userId: input.userId,
    status: input.status ?? { not: "DELETED" },
  };
  if (input.workspaceId) {
    where.OR = [{ workspaceId: input.workspaceId }, { workspaceId: null }];
  }
  if (input.type) where.type = input.type;
  if (input.q && input.q.trim()) {
    where.content = { contains: input.q.trim(), mode: "insensitive" };
  }

  const rows = await db.memory.findMany({
    where,
    include: { embedding: { select: { id: true, model: true, dimensions: true } } },
    orderBy: [{ updatedAt: "desc" }],
    take: 100,
  });

  return rows.map(serializeMemory);
}

export async function createMemory(input: {
  userId: string;
  workspaceId: string | null;
  type: MemoryType;
  content: string;
  sourceRef?: string | null;
  expiresAt?: Date | null;
  requestId?: string;
}) {
  const trimmed = input.content.trim();
  if (!trimmed) {
    throw new AppError("VALIDATION_ERROR", "Memory content is required.", 400);
  }
  const sensitiveReason = detectSensitiveMemoryContent(trimmed);
  if (sensitiveReason) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Refused to store sensitive content (${sensitiveReason}) in long-term AI memory.`,
      400,
    );
  }

  const created = await db.memory.create({
    data: {
      userId: input.userId,
      workspaceId: input.workspaceId,
      type: input.type,
      content: trimmed.slice(0, 1000),
      sourceRef: input.sourceRef?.trim() || "user_explicit",
      confidence: null, // explicit user memory; never fake model confidence
      status: "ACTIVE",
      expiresAt: input.expiresAt ?? null,
    },
    include: { embedding: { select: { id: true, model: true, dimensions: true } } },
  });

  await indexMemoryEmbedding({
    memoryId: created.id,
    userId: input.userId,
    workspaceId: input.workspaceId,
    content: created.content,
  }).catch(() => false);

  await recordAuditEvent({
    workspaceId: input.workspaceId,
    actorUserId: input.userId,
    action: "ai.memory.created",
    entityType: "memory",
    entityId: created.id,
    result: "SUCCESS",
    requestId: input.requestId,
    metadata: { type: created.type },
  });

  const refreshed = await db.memory.findUnique({
    where: { id: created.id },
    include: { embedding: { select: { id: true, model: true, dimensions: true } } },
  });
  return serializeMemory(refreshed ?? created);
}

export async function updateMemory(input: {
  userId: string;
  memoryId: string;
  content?: string;
  type?: MemoryType;
  status?: MemoryStatus;
  requestId?: string;
}) {
  const existing = await db.memory.findFirst({
    where: { id: input.memoryId, userId: input.userId },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Memory not found.", 404);
  }

  const nextContent = input.content !== undefined ? input.content.trim() : existing.content;
  if (!nextContent) {
    throw new AppError("VALIDATION_ERROR", "Memory content cannot be empty.", 400);
  }
  const sensitiveReason = detectSensitiveMemoryContent(nextContent);
  if (sensitiveReason) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Refused to store sensitive content (${sensitiveReason}) in long-term AI memory.`,
      400,
    );
  }

  const nextStatus = input.status ?? existing.status;

  await db.memory.update({
    where: { id: existing.id },
    data: {
      content: nextContent.slice(0, 1000),
      type: input.type ?? existing.type,
      status: nextStatus,
    },
  });

  // Always propagate archive/delete immediately to MemoryEmbedding (zero stale vectors)
  if (nextStatus !== "ACTIVE") {
    await db.memoryEmbedding.deleteMany({ where: { memoryId: existing.id } });
  } else if (input.content !== undefined && input.content.trim() !== existing.content) {
    await db.memoryEmbedding.deleteMany({ where: { memoryId: existing.id } });
    await indexMemoryEmbedding({
      memoryId: existing.id,
      userId: input.userId,
      workspaceId: existing.workspaceId,
      content: nextContent,
    }).catch(() => false);
  }

  await recordAuditEvent({
    workspaceId: existing.workspaceId,
    actorUserId: input.userId,
    action: "ai.memory.updated",
    entityType: "memory",
    entityId: existing.id,
    result: "SUCCESS",
    requestId: input.requestId,
    metadata: { status: nextStatus },
  });

  const refreshed = await db.memory.findUniqueOrThrow({
    where: { id: existing.id },
    include: { embedding: { select: { id: true, model: true, dimensions: true } } },
  });
  return serializeMemory(refreshed);
}

/**
 * Permanently removes memory AND cascades embedding deletion (zero orphaned vectors).
 */
export async function deleteMemory(userId: string, memoryId: string, requestId?: string) {
  const existing = await db.memory.findFirst({
    where: { id: memoryId, userId },
    select: { id: true, workspaceId: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Memory not found.", 404);
  }
  await db.memoryEmbedding.deleteMany({ where: { memoryId: existing.id } });
  await db.memory.delete({ where: { id: existing.id } });
  await recordAuditEvent({
    workspaceId: existing.workspaceId,
    actorUserId: userId,
    action: "ai.memory.deleted",
    entityType: "memory",
    entityId: existing.id,
    result: "SUCCESS",
    requestId,
  });
  return { deleted: true };
}
