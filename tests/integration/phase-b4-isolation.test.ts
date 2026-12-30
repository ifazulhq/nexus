import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import { setTestAIProviderOverride } from "@/lib/ai/registry";
import { DAILY_TOKEN_QUOTA } from "@/lib/ai/pricing";
import type { AIProviderAdapter } from "@/lib/ai/types";
import { buildAuthorizedRagPackage } from "@/domains/intelligence/rag";
import {
  assertWithinDailyQuota,
  createConversation,
  deleteConversation,
  getConversationWithMessages,
} from "@/domains/intelligence/service";
import { createMemory, deleteMemory, updateMemory } from "@/domains/memory/service";

const MOCK_PROVIDER: AIProviderAdapter = {
  id: "gemini",
  chatModel: "mock-chat",
  embeddingModel: "mock-embed",
  capabilities: { streaming: true, toolCalling: false, embeddings: true, multimodal: false },
  isConfigured: () => true,
  async *generateStream() {
    yield { textDelta: "Mock streamed response." };
    yield { usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 } };
  },
  async embedText() {
    return {
      vector: [0.1, 0.2, 0.3, 0.4],
      model: "mock-embed",
      dimensions: 4,
      tokenEstimate: 6,
    };
  },
};

describe("Phase B4 RAG isolation, pgvector memory cascade & quota enforcement (live PostgreSQL)", () => {
  const suffix = randomUUID().slice(0, 8);
  const marker = `quantumledger${suffix}`;
  let userAId = "";
  let userBId = "";
  let sharedWsId = "";

  beforeAll(async () => {
    setTestAIProviderOverride(MOCK_PROVIDER);
    const [uA, uB] = await Promise.all([
      db.user.create({ data: { email: `b4-a-${suffix}@test.local`, name: "B4 Alpha" } }),
      db.user.create({ data: { email: `b4-b-${suffix}@test.local`, name: "B4 Beta" } }),
    ]);
    userAId = uA.id;
    userBId = uB.id;
    await ensureUserBootstrapped({ userId: userAId, name: uA.name, email: uA.email });
    await ensureUserBootstrapped({ userId: userBId, name: uB.name, email: uB.email });

    const shared = await db.workspace.create({
      data: {
        name: `Shared B4 ${suffix}`,
        slug: `shared-b4-${suffix}`,
        type: "SHARED",
        ownerUserId: userAId,
        members: {
          create: [
            { userId: userAId, role: "OWNER", status: "ACTIVE" },
            { userId: userBId, role: "MEMBER", status: "ACTIVE" },
          ],
        },
      },
    });
    sharedWsId = shared.id;
  });

  afterAll(async () => {
    setTestAIProviderOverride(null);
    const ids = [userAId, userBId].filter(Boolean);
    if (ids.length > 0) {
      await db.auditLog.deleteMany({ where: { actorUserId: { in: ids } } });
      await db.activityEvent.deleteMany({ where: { actorUserId: { in: ids } } });
      await db.workspace.deleteMany({ where: { ownerUserId: { in: ids } } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
    }
    await db.$disconnect();
  });

  it("blocks cross-tenant RAG leakage even inside the same SHARED workspace", async () => {
    await db.transaction.create({
      data: {
        workspaceId: sharedWsId,
        ownerUserId: userAId,
        type: "EXPENSE",
        amount: "123.4500",
        currency: "USD",
        merchant: `Private Vendor ${marker}`,
        occurredAt: new Date("2026-12-20T12:00:00.000Z"),
      },
    });

    const doc = await db.document.create({
      data: {
        workspaceId: sharedWsId,
        ownerUserId: userAId,
        originalName: `secret-${marker}.txt`,
        mimeType: "text/plain",
        extension: ".txt",
        sizeBytes: 32,
        storageKey: `b4-test/${suffix}.bin`,
        checksum: "sum",
        extractedText: `Secret contract details ${marker}`,
      },
    });
    await db.documentChunk.create({
      data: {
        documentId: doc.id,
        workspaceId: sharedWsId,
        ownerUserId: userAId,
        chunkIndex: 0,
        content: `Secret contract clause ${marker}`,
        tokenEstimate: 10,
      },
    });

    // User A retrieves their private finance record inside <untrusted_workspace_data>
    const ragA = await buildAuthorizedRagPackage({
      userId: userAId,
      workspaceId: sharedWsId,
      query: `How much did I spend at ${marker}?`,
    });
    expect(ragA.insufficientEvidence).toBe(false);
    expect(ragA.contextText).toContain("<untrusted_workspace_data>");
    expect(ragA.sources.some((s) => s.type === "transaction")).toBe(true);

    // User B in the SAME SHARED workspace sees ZERO of User A's records and hits insufficientEvidence
    const ragB = await buildAuthorizedRagPackage({
      userId: userBId,
      workspaceId: sharedWsId,
      query: `How much did I spend at ${marker}?`,
    });
    expect(ragB.insufficientEvidence).toBe(true);
    expect(ragB.sources).toHaveLength(0);
    expect(ragB.contextText).toBe("");

    const ragBDoc = await buildAuthorizedRagPackage({
      userId: userBId,
      workspaceId: sharedWsId,
      query: `Summarize the document ${marker}`,
    });
    expect(ragBDoc.insufficientEvidence).toBe(true);
    expect(ragBDoc.sources).toHaveLength(0);
  });

  it("indexes memory embeddings in pgvector and cascades delete on archive and delete", async () => {
    const mem = await createMemory({
      userId: userAId,
      workspaceId: sharedWsId,
      type: "PROFILE",
      content: `Prefers concise summaries about ${marker}`,
    });
    expect(mem.hasEmbedding).toBe(true);
    expect(await db.memoryEmbedding.count({ where: { memoryId: mem.id } })).toBe(1);

    // RAG uses pgvector for User A
    const ragMemA = await buildAuthorizedRagPackage({
      userId: userAId,
      workspaceId: sharedWsId,
      query: `Tell me about ${marker}`,
    });
    expect(ragMemA.vectorUsed).toBe(true);
    expect(ragMemA.sources.some((s) => s.type === "memory" && s.id === mem.id)).toBe(true);

    // Archive removes embedding immediately
    await updateMemory({ userId: userAId, memoryId: mem.id, status: "ARCHIVED" });
    expect(await db.memoryEmbedding.count({ where: { memoryId: mem.id } })).toBe(0);

    // Delete removes memory completely
    await deleteMemory(userAId, mem.id);
    expect(await db.memory.count({ where: { id: mem.id } })).toBe(0);
  });

  it("isolates conversations and enforces daily AI token quota", async () => {
    const convo = await createConversation(sharedWsId, userAId, "Alpha Private Chat");
    await expect(getConversationWithMessages(sharedWsId, userBId, convo.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(deleteConversation(sharedWsId, userBId, convo.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await db.aIUsageRecord.create({
      data: {
        userId: userBId,
        workspaceId: sharedWsId,
        provider: "gemini",
        model: "mock-chat",
        operation: "chat",
        promptTokens: DAILY_TOKEN_QUOTA,
        completionTokens: 0,
        totalTokens: DAILY_TOKEN_QUOTA,
        estimatedCostUsd: "0.015000",
      },
    });
    await expect(assertWithinDailyQuota(userBId)).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });
});
