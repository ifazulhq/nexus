import { existsSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import {
  confirmReceiptToTransaction,
  createSignedDownloadUrl,
  deleteDocument,
  getDocumentById,
  listDocuments,
  readSignedDocumentBytes,
  uploadDocument,
} from "@/domains/documents/service";

const VALID_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]);

describe("Phase B2 Documents storage, signed URLs, delete cascade, receipt review & privacy isolation (live PostgreSQL)", () => {
  const suffix = randomUUID().slice(0, 8);
  let userAId = "";
  let userBId = "";
  let wsAId = "";
  let sharedWsId = "";

  beforeAll(async () => {
    const [uA, uB] = await Promise.all([
      db.user.create({ data: { email: `b2-a-${suffix}@test.local`, name: "B2 Alpha" } }),
      db.user.create({ data: { email: `b2-b-${suffix}@test.local`, name: "B2 Beta" } }),
    ]);
    userAId = uA.id;
    userBId = uB.id;
    wsAId = (await ensureUserBootstrapped({ userId: userAId, name: uA.name, email: uA.email }))
      .personalWorkspaceId;
    await ensureUserBootstrapped({ userId: userBId, name: uB.name, email: uB.email });

    const shared = await db.workspace.create({
      data: {
        name: `Shared B2 ${suffix}`,
        slug: `shared-b2-${suffix}`,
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
    const ids = [userAId, userBId].filter(Boolean);
    if (ids.length > 0) {
      await db.auditLog.deleteMany({ where: { actorUserId: { in: ids } } });
      await db.activityEvent.deleteMany({ where: { actorUserId: { in: ids } } });
      await db.workspace.deleteMany({ where: { ownerUserId: { in: ids } } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
    }
    await db.$disconnect();
  });

  it("uploads text doc, creates chunks, serves via valid signed URL, blocks tampering, and cascades delete to disk", async () => {
    const uploaded = await uploadDocument({
      workspaceId: wsAId,
      ownerUserId: userAId,
      fileName: `contract-${suffix}.txt`,
      buffer: Buffer.from("Annual lease agreement content for testing extraction."),
      tags: ["legal"],
    });

    expect(uploaded.extractedTextStatus).toBe("EXTRACTED");
    expect(uploaded.chunkCount).toBe(1);
    expect(uploaded.malwareScanStatus).toBe("NOT_CONFIGURED");

    const dbRow = await db.document.findUniqueOrThrow({ where: { id: uploaded.id } });
    const fullDiskPath = path.resolve(
      process.env.STORAGE_LOCAL_ROOT ?? "./.nexus-storage",
      dbRow.storageKey,
    );
    expect(existsSync(fullDiskPath)).toBe(true);

    const signed = await createSignedDownloadUrl(wsAId, userAId, uploaded.id);
    const parsedUrl = new URL(`http://localhost${signed.url}`);
    const { buffer } = await readSignedDocumentBytes({
      documentId: uploaded.id,
      workspaceId: wsAId,
      userId: userAId,
      expRaw: parsedUrl.searchParams.get("exp"),
      sigRaw: parsedUrl.searchParams.get("sig"),
    });
    expect(buffer.toString("utf8")).toContain("Annual lease agreement");

    // Expired or tampered signature rejected
    await expect(
      readSignedDocumentBytes({
        documentId: uploaded.id,
        workspaceId: wsAId,
        userId: userAId,
        expRaw: "1000000",
        sigRaw: parsedUrl.searchParams.get("sig"),
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Cross-user reuse rejected even with valid signature
    await expect(
      readSignedDocumentBytes({
        documentId: uploaded.id,
        workspaceId: wsAId,
        userId: userBId,
        expRaw: parsedUrl.searchParams.get("exp"),
        sigRaw: parsedUrl.searchParams.get("sig"),
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Delete cascades chunks and removes file bytes from disk
    await deleteDocument(wsAId, userAId, uploaded.id);
    expect(existsSync(fullDiskPath)).toBe(false);
    expect(await db.documentChunk.count({ where: { documentId: uploaded.id } })).toBe(0);
  });

  it("holds receipts in PROPOSED state until user confirms, then creates OCR Transaction once", async () => {
    const doc = await uploadDocument({
      workspaceId: sharedWsId,
      ownerUserId: userAId,
      fileName: `receipt-${suffix}.png`,
      buffer: VALID_PNG,
      isReceipt: true,
    });
    expect(doc.extractedTextStatus).toBe("OCR_REQUIRED");

    const detail = await getDocumentById(sharedWsId, userAId, doc.id);
    expect(detail.receiptExtractions).toHaveLength(1);
    const proposal = detail.receiptExtractions[0]!;
    expect(proposal.status).toBe("PROPOSED");

    // Zero transactions created automatically!
    expect(
      await db.transaction.count({ where: { workspaceId: sharedWsId, ownerUserId: userAId } }),
    ).toBe(0);

    // Same-workspace User B CANNOT list, inspect, or delete User A's private document
    expect(await listDocuments({ workspaceId: sharedWsId, ownerUserId: userBId })).toHaveLength(0);
    await expect(getDocumentById(sharedWsId, userBId, doc.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(deleteDocument(sharedWsId, userBId, doc.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    // User A confirms -> creates single OCR Transaction atomically
    const confirmed = await confirmReceiptToTransaction(sharedWsId, userAId, proposal.id, {
      type: "EXPENSE",
      amount: "29.95",
      currency: "USD",
      merchant: "Hardware Shop",
      occurredAt: "2026-12-28",
    });
    expect(confirmed.extraction.status).toBe("CONFIRMED");

    // Re-confirming rejected (idempotent double-submit guard)
    await expect(
      confirmReceiptToTransaction(sharedWsId, userAId, proposal.id, {
        type: "EXPENSE",
        amount: "29.95",
        currency: "USD",
        merchant: "Hardware Shop",
        occurredAt: "2026-12-28",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    // Cleanup disk file for receipt doc
    await deleteDocument(sharedWsId, userAId, doc.id);
  });
});
