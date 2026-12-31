import type { Prisma, TransactionType } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordActivityEvent, recordAuditEvent } from "@/lib/audit";
import { getServerEnv, isNonPlaceholderSecret } from "@/lib/env";
import {
  normalizeCurrency,
  parseMoneyToScaled,
  scaledToDecimalString,
  scaledToDisplayDecimal,
  toScaledMoney,
} from "@/lib/money";
import { buildTransactionDedupeHash } from "@/domains/finance/csv";
import { ensureDefaultFinanceCategories } from "@/domains/finance/service";
import { getStorageAdapter, getStorageAdapterForDriver } from "@/lib/storage";
import { scanBufferForMalware } from "@/lib/storage/scanner";
import {
  DEFAULT_SIGNED_URL_TTL_SECONDS,
  signDownloadToken,
  verifyDownloadToken,
} from "@/lib/storage/signing";
import { buildDocumentChunks, extractDocumentText } from "./extractor";
import { sanitizeDisplayFilename, validateUploadedFile } from "./validation";

function parseDateInput(raw: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T12:00:00.000Z`);
  }
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) {
    throw new AppError("VALIDATION_ERROR", "Invalid date value.", 400);
  }
  return dt;
}

export function isOcrProviderConfigured(): boolean {
  const env = getServerEnv();
  return isNonPlaceholderSecret(env.GEMINI_API_KEY) || isNonPlaceholderSecret(env.OPENAI_API_KEY);
}

function serializeDocument(doc: {
  id: string;
  folderId: string | null;
  originalName: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  storageDriver: string;
  checksum: string;
  processingStatus: string;
  extractedTextStatus: string;
  extractedText: string | null;
  processingNote: string | null;
  isReceipt: boolean;
  malwareScanStatus: string;
  createdAt: Date;
  updatedAt: Date;
  folder?: { id: string; name: string } | null;
  tags?: Array<{ tag: { id: string; name: string } }>;
  _count?: { chunks: number; receiptExtractions: number };
}) {
  return {
    id: doc.id,
    folderId: doc.folderId,
    folderName: doc.folder?.name ?? null,
    originalName: doc.originalName,
    mimeType: doc.mimeType,
    extension: doc.extension,
    sizeBytes: doc.sizeBytes,
    storageDriver: doc.storageDriver,
    checksum: doc.checksum,
    processingStatus: doc.processingStatus,
    extractedTextStatus: doc.extractedTextStatus,
    extractedTextPreview: doc.extractedText ? doc.extractedText.slice(0, 600) : null,
    processingNote: doc.processingNote,
    isReceipt: doc.isReceipt,
    malwareScanStatus: doc.malwareScanStatus,
    chunkCount: doc._count?.chunks ?? 0,
    receiptCount: doc._count?.receiptExtractions ?? 0,
    tags: (doc.tags ?? []).map((t) => t.tag),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function serializeReceipt(r: {
  id: string;
  documentId: string;
  transactionId: string | null;
  provider: string;
  status: string;
  confidence: number | null;
  proposedType: TransactionType;
  proposedAmount: { toString(): string } | null;
  proposedCurrency: string;
  proposedMerchant: string | null;
  proposedOccurredAt: Date | null;
  proposedDescription: string | null;
  proposedCategoryId: string | null;
  extractionNote: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  document?: { id: string; originalName: string; mimeType: string; sizeBytes: number };
}) {
  return {
    id: r.id,
    documentId: r.documentId,
    documentName: r.document?.originalName ?? null,
    documentMimeType: r.document?.mimeType ?? null,
    transactionId: r.transactionId,
    provider: r.provider,
    status: r.status,
    confidence: r.confidence,
    proposedType: r.proposedType,
    proposedAmount: r.proposedAmount
      ? scaledToDisplayDecimal(toScaledMoney(r.proposedAmount))
      : null,
    proposedCurrency: r.proposedCurrency,
    proposedMerchant: r.proposedMerchant,
    proposedOccurredDate: r.proposedOccurredAt
      ? r.proposedOccurredAt.toISOString().slice(0, 10)
      : null,
    proposedDescription: r.proposedDescription,
    proposedCategoryId: r.proposedCategoryId,
    extractionNote: r.extractionNote,
    reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  };
}

async function assertFolderInWorkspace(workspaceId: string, folderId: string | null | undefined) {
  if (!folderId) return;
  const folder = await db.folder.findFirst({
    where: { id: folderId, workspaceId },
    select: { id: true },
  });
  if (!folder) {
    throw new AppError("NOT_FOUND", "Folder not found in this workspace.", 404);
  }
}

export async function listDocuments(input: {
  workspaceId: string;
  ownerUserId: string;
  folderId?: string;
  isReceipt?: boolean;
  q?: string;
}) {
  const where: Prisma.DocumentWhereInput = {
    workspaceId: input.workspaceId,
    ownerUserId: input.ownerUserId,
  };
  if (input.folderId) where.folderId = input.folderId;
  if (input.isReceipt !== undefined) where.isReceipt = input.isReceipt;
  if (input.q && input.q.trim()) {
    const query = input.q.trim();
    where.OR = [
      { originalName: { contains: query, mode: "insensitive" } },
      { extractedText: { contains: query, mode: "insensitive" } },
    ];
  }

  const docs = await db.document.findMany({
    where,
    include: {
      folder: { select: { id: true, name: true } },
      tags: { include: { tag: { select: { id: true, name: true } } } },
      _count: { select: { chunks: true, receiptExtractions: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return docs.map(serializeDocument);
}

export async function getDocumentById(
  workspaceId: string,
  ownerUserId: string,
  documentId: string,
) {
  const doc = await db.document.findFirst({
    where: { id: documentId, workspaceId, ownerUserId },
    include: {
      folder: { select: { id: true, name: true } },
      tags: { include: { tag: { select: { id: true, name: true } } } },
      _count: { select: { chunks: true, receiptExtractions: true } },
      receiptExtractions: { orderBy: { createdAt: "desc" }, take: 10 },
    },
  });
  if (!doc) {
    throw new AppError("NOT_FOUND", "Document not found.", 404);
  }
  return {
    ...serializeDocument(doc),
    extractedText: doc.extractedText,
    receiptExtractions: doc.receiptExtractions.map(serializeReceipt),
  };
}

export async function uploadDocument(input: {
  workspaceId: string;
  ownerUserId: string;
  fileName: string;
  declaredMime?: string | null;
  buffer: Buffer;
  folderId?: string | null;
  isReceipt?: boolean;
  tags?: string[];
  requestId?: string;
}) {
  await assertFolderInWorkspace(input.workspaceId, input.folderId);
  const validated = validateUploadedFile({
    workspaceId: input.workspaceId,
    fileName: input.fileName,
    declaredMime: input.declaredMime,
    buffer: input.buffer,
  });

  const scan = await scanBufferForMalware(input.buffer, validated.mimeType);
  if (scan.status === "INFECTED") {
    await recordAuditEvent({
      workspaceId: input.workspaceId,
      actorUserId: input.ownerUserId,
      action: "document.upload.rejected_malware",
      entityType: "document",
      result: "DENIED",
      requestId: input.requestId,
      metadata: { extension: validated.extension, sizeBytes: validated.sizeBytes },
    });
    throw new AppError("VALIDATION_ERROR", "Uploaded file failed malware screening.", 400);
  }

  const storage = getStorageAdapter();
  await storage.put({
    key: validated.storageKey,
    body: input.buffer,
    contentType: validated.mimeType,
  });

  const extraction = extractDocumentText(input.buffer, validated.mimeType);
  const chunks = extraction.text ? buildDocumentChunks(extraction.text) : [];
  const cleanTags = [
    ...new Set((input.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean)),
  ].slice(0, 20);

  let created;
  try {
    created = await db.$transaction(async (tx) => {
      const tagRecords = await Promise.all(
        cleanTags.map((name) =>
          tx.tag.upsert({
            where: { workspaceId_name: { workspaceId: input.workspaceId, name } },
            update: {},
            create: { workspaceId: input.workspaceId, name },
            select: { id: true },
          }),
        ),
      );

      const doc = await tx.document.create({
        data: {
          workspaceId: input.workspaceId,
          ownerUserId: input.ownerUserId,
          folderId: input.folderId ?? null,
          originalName: validated.originalName,
          mimeType: validated.mimeType,
          extension: validated.extension,
          sizeBytes: validated.sizeBytes,
          storageDriver: storage.driver,
          storageKey: validated.storageKey,
          checksum: validated.checksum,
          processingStatus: extraction.status === "FAILED" ? "FAILED" : "READY",
          extractedTextStatus: extraction.status,
          extractedText: extraction.text,
          processingNote: extraction.note,
          isReceipt: Boolean(input.isReceipt),
          malwareScanStatus: scan.status,
          tags:
            tagRecords.length > 0
              ? { createMany: { data: tagRecords.map((t) => ({ tagId: t.id })) } }
              : undefined,
          chunks:
            chunks.length > 0
              ? {
                  createMany: {
                    data: chunks.map((c) => ({
                      workspaceId: input.workspaceId,
                      ownerUserId: input.ownerUserId,
                      chunkIndex: c.chunkIndex,
                      content: c.content,
                      tokenEstimate: c.tokenEstimate,
                      sectionLabel: c.sectionLabel,
                    })),
                  },
                }
              : undefined,
        },
        include: {
          folder: { select: { id: true, name: true } },
          tags: { include: { tag: { select: { id: true, name: true } } } },
          _count: { select: { chunks: true, receiptExtractions: true } },
        },
      });

      if (input.isReceipt) {
        const ocrReady = isOcrProviderConfigured();
        await tx.receiptExtraction.create({
          data: {
            documentId: doc.id,
            workspaceId: input.workspaceId,
            ownerUserId: input.ownerUserId,
            provider: "none_configured",
            status: "PROPOSED",
            confidence: null,
            proposedType: "EXPENSE",
            proposedCurrency: "USD",
            extractionNote: ocrReady
              ? "Automated receipt vision extraction is not yet enabled — review and enter fields manually before confirming."
              : "OCR provider not configured — review the receipt and enter transaction fields manually before confirming.",
          },
        });
      }

      return doc;
    });
  } catch (error) {
    // Prevent orphaned stored bytes if DB transaction fails
    await storage.delete(validated.storageKey).catch(() => undefined);
    throw error;
  }

  await Promise.all([
    recordActivityEvent({
      workspaceId: input.workspaceId,
      actorUserId: input.ownerUserId,
      action: "document.uploaded",
      entityType: "document",
      entityId: created.id,
      metadata: {
        mimeType: created.mimeType,
        sizeBytes: created.sizeBytes,
        isReceipt: created.isReceipt,
      },
    }),
    recordAuditEvent({
      workspaceId: input.workspaceId,
      actorUserId: input.ownerUserId,
      action: "document.uploaded",
      entityType: "document",
      entityId: created.id,
      result: "SUCCESS",
      requestId: input.requestId,
      metadata: {
        mimeType: created.mimeType,
        sizeBytes: created.sizeBytes,
        driver: storage.driver,
      },
    }),
  ]);

  return serializeDocument(created);
}

export async function updateDocumentMetadata(
  workspaceId: string,
  ownerUserId: string,
  documentId: string,
  input: {
    originalName?: string;
    folderId?: string | null;
    isReceipt?: boolean;
    tags?: string[];
  },
) {
  const existing = await db.document.findFirst({
    where: { id: documentId, workspaceId, ownerUserId },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Document not found.", 404);
  }
  if (input.folderId !== undefined) {
    await assertFolderInWorkspace(workspaceId, input.folderId);
  }

  const updated = await db.$transaction(async (tx) => {
    if (input.tags !== undefined) {
      await tx.documentTag.deleteMany({ where: { documentId } });
      const cleanTags = [
        ...new Set(input.tags.map((t) => t.trim().toLowerCase()).filter(Boolean)),
      ].slice(0, 20);
      for (const name of cleanTags) {
        const tag = await tx.tag.upsert({
          where: { workspaceId_name: { workspaceId, name } },
          update: {},
          create: { workspaceId, name },
          select: { id: true },
        });
        await tx.documentTag.create({ data: { documentId, tagId: tag.id } });
      }
    }

    return tx.document.update({
      where: { id: documentId },
      data: {
        originalName: input.originalName
          ? sanitizeDisplayFilename(input.originalName)
          : existing.originalName,
        folderId: input.folderId !== undefined ? input.folderId : existing.folderId,
        isReceipt: input.isReceipt ?? existing.isReceipt,
      },
      include: {
        folder: { select: { id: true, name: true } },
        tags: { include: { tag: { select: { id: true, name: true } } } },
        _count: { select: { chunks: true, receiptExtractions: true } },
      },
    });
  });

  return serializeDocument(updated);
}

export async function reprocessDocument(
  workspaceId: string,
  ownerUserId: string,
  documentId: string,
) {
  const existing = await db.document.findFirst({
    where: { id: documentId, workspaceId, ownerUserId },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Document not found.", 404);
  }
  const storage = getStorageAdapterForDriver(existing.storageDriver);
  const buffer = await storage.get(existing.storageKey);
  const extraction = extractDocumentText(buffer, existing.mimeType);
  const chunks = extraction.text ? buildDocumentChunks(extraction.text) : [];

  const updated = await db.$transaction(async (tx) => {
    await tx.documentChunk.deleteMany({ where: { documentId } });
    return tx.document.update({
      where: { id: documentId },
      data: {
        processingStatus: extraction.status === "FAILED" ? "FAILED" : "READY",
        extractedTextStatus: extraction.status,
        extractedText: extraction.text,
        processingNote: extraction.note,
        chunks:
          chunks.length > 0
            ? {
                createMany: {
                  data: chunks.map((c) => ({
                    workspaceId,
                    ownerUserId,
                    chunkIndex: c.chunkIndex,
                    content: c.content,
                    tokenEstimate: c.tokenEstimate,
                    sectionLabel: c.sectionLabel,
                  })),
                },
              }
            : undefined,
      },
      include: {
        folder: { select: { id: true, name: true } },
        tags: { include: { tag: { select: { id: true, name: true } } } },
        _count: { select: { chunks: true, receiptExtractions: true } },
      },
    });
  });

  return serializeDocument(updated);
}

export async function deleteDocument(
  workspaceId: string,
  ownerUserId: string,
  documentId: string,
  requestId?: string,
) {
  const existing = await db.document.findFirst({
    where: { id: documentId, workspaceId, ownerUserId },
    select: { id: true, storageDriver: true, storageKey: true, originalName: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Document not found.", 404);
  }

  // Cascade deletes DocumentChunk, DocumentTag, ReceiptExtraction inside PostgreSQL
  await db.document.delete({ where: { id: documentId } });
  const storage = getStorageAdapterForDriver(existing.storageDriver);
  await storage.delete(existing.storageKey);

  await recordAuditEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: "document.deleted",
    entityType: "document",
    entityId: documentId,
    result: "SUCCESS",
    requestId,
    metadata: { driver: existing.storageDriver },
  });

  return { deleted: true };
}

export async function createSignedDownloadUrl(
  workspaceId: string,
  ownerUserId: string,
  documentId: string,
  disposition: "attachment" | "inline" = "attachment",
) {
  const doc = await db.document.findFirst({
    where: { id: documentId, workspaceId, ownerUserId },
    select: { id: true, mimeType: true },
  });
  if (!doc) {
    throw new AppError("NOT_FOUND", "Document not found.", 404);
  }
  const safeInline =
    disposition === "inline" &&
    (doc.mimeType === "application/pdf" ||
      doc.mimeType === "image/png" ||
      doc.mimeType === "image/jpeg" ||
      doc.mimeType === "image/webp");
  const finalDisposition = safeInline ? "inline" : "attachment";
  const { exp, sig } = signDownloadToken({
    documentId: doc.id,
    userId: ownerUserId,
    workspaceId,
    ttlSeconds: DEFAULT_SIGNED_URL_TTL_SECONDS,
  });
  const params = new URLSearchParams({
    workspaceId,
    exp: String(exp),
    sig,
    disposition: finalDisposition,
  });
  return {
    url: `/api/documents/${doc.id}/download?${params.toString()}`,
    expiresAt: new Date(exp * 1000).toISOString(),
    ttlSeconds: DEFAULT_SIGNED_URL_TTL_SECONDS,
  };
}

export async function readSignedDocumentBytes(input: {
  documentId: string;
  workspaceId: string;
  userId: string;
  expRaw: string | null;
  sigRaw: string | null;
}) {
  const validSig = verifyDownloadToken({
    documentId: input.documentId,
    userId: input.userId,
    workspaceId: input.workspaceId,
    expRaw: input.expRaw,
    sigRaw: input.sigRaw,
  });
  if (!validSig) {
    throw new AppError("FORBIDDEN", "Download link is invalid or expired.", 403);
  }

  const doc = await db.document.findFirst({
    where: {
      id: input.documentId,
      workspaceId: input.workspaceId,
      ownerUserId: input.userId,
    },
  });
  if (!doc) {
    throw new AppError("NOT_FOUND", "Document not found.", 404);
  }

  const storage = getStorageAdapterForDriver(doc.storageDriver);
  const buffer = await storage.get(doc.storageKey);
  return { doc, buffer };
}

// =============================================================================
// Receipt Capture & Mandatory Review Flow
// =============================================================================

export async function listReceiptExtractions(workspaceId: string, ownerUserId: string) {
  const rows = await db.receiptExtraction.findMany({
    where: { workspaceId, ownerUserId },
    include: {
      document: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true } },
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 100,
  });
  return rows.map(serializeReceipt);
}

export async function proposeReceiptExtraction(
  workspaceId: string,
  ownerUserId: string,
  documentId: string,
  input: {
    type?: TransactionType;
    amount?: string | null;
    currency?: string;
    merchant?: string | null;
    occurredAt?: string | null;
    description?: string | null;
    categoryId?: string | null;
  },
) {
  const doc = await db.document.findFirst({
    where: { id: documentId, workspaceId, ownerUserId },
    select: { id: true },
  });
  if (!doc) {
    throw new AppError("NOT_FOUND", "Document not found.", 404);
  }

  const created = await db.receiptExtraction.create({
    data: {
      documentId,
      workspaceId,
      ownerUserId,
      provider: isOcrProviderConfigured() ? "manual" : "none_configured",
      status: "PROPOSED",
      confidence: null,
      proposedType: input.type ?? "EXPENSE",
      proposedAmount: input.amount ? scaledToDecimalString(parseMoneyToScaled(input.amount)) : null,
      proposedCurrency: normalizeCurrency(input.currency ?? "USD"),
      proposedMerchant: input.merchant?.trim() || null,
      proposedOccurredAt: input.occurredAt ? parseDateInput(input.occurredAt) : null,
      proposedDescription: input.description?.trim() || null,
      proposedCategoryId: input.categoryId ?? null,
      extractionNote:
        "OCR provider not configured — values entered manually for your review before creating a transaction.",
    },
    include: {
      document: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true } },
    },
  });

  await db.document.update({
    where: { id: documentId },
    data: { isReceipt: true },
  });

  return serializeReceipt(created);
}

/**
 * Atomically converts a user-reviewed PROPOSED receipt extraction into a Finance Transaction.
 * Never executes automatically without explicit confirmation.
 */
export async function confirmReceiptToTransaction(
  workspaceId: string,
  ownerUserId: string,
  extractionId: string,
  input: {
    accountId?: string | null;
    categoryId?: string | null;
    type: TransactionType;
    amount: string;
    currency: string;
    merchant?: string | null;
    occurredAt: string;
    description?: string | null;
  },
  requestId?: string,
) {
  await ensureDefaultFinanceCategories(workspaceId);
  const amountScaled = parseMoneyToScaled(input.amount);
  if (amountScaled <= 0n) {
    throw new AppError("VALIDATION_ERROR", "Amount must be positive.", 400);
  }
  const amountDecimal = scaledToDecimalString(amountScaled);
  const currency = normalizeCurrency(input.currency);
  const occurredAt = parseDateInput(input.occurredAt);
  const merchant = input.merchant?.trim() || null;
  const description = input.description?.trim() || null;

  const result = await db.$transaction(async (tx) => {
    const extraction = await tx.receiptExtraction.findFirst({
      where: { id: extractionId, workspaceId, ownerUserId },
    });
    if (!extraction) {
      throw new AppError("NOT_FOUND", "Receipt extraction not found.", 404);
    }
    if (extraction.status !== "PROPOSED") {
      throw new AppError("CONFLICT", "This receipt proposal has already been reviewed.", 409);
    }

    if (input.accountId) {
      const account = await tx.financialAccount.findFirst({
        where: { id: input.accountId, workspaceId, ownerUserId },
        select: { id: true },
      });
      if (!account) {
        throw new AppError("NOT_FOUND", "Financial account not found.", 404);
      }
    }
    if (input.categoryId) {
      const category = await tx.financeCategory.findFirst({
        where: { id: input.categoryId, workspaceId },
        select: { id: true },
      });
      if (!category) {
        throw new AppError("NOT_FOUND", "Finance category not found.", 404);
      }
    }

    const transaction = await tx.transaction.create({
      data: {
        workspaceId,
        ownerUserId,
        accountId: input.accountId ?? null,
        categoryId: input.categoryId ?? null,
        type: input.type,
        amount: amountDecimal,
        currency,
        merchant,
        description,
        occurredAt,
        source: "OCR",
        dedupeHash: buildTransactionDedupeHash({
          workspaceId,
          ownerUserId,
          occurredDateIso: occurredAt.toISOString().slice(0, 10),
          type: input.type,
          amountDecimal,
          currency,
          merchant,
          description,
        }),
      },
    });

    const updatedExtraction = await tx.receiptExtraction.update({
      where: { id: extractionId },
      data: {
        status: "CONFIRMED",
        transactionId: transaction.id,
        proposedType: input.type,
        proposedAmount: amountDecimal,
        proposedCurrency: currency,
        proposedMerchant: merchant,
        proposedOccurredAt: occurredAt,
        proposedDescription: description,
        proposedCategoryId: input.categoryId ?? null,
        reviewedAt: new Date(),
      },
      include: {
        document: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true } },
      },
    });

    return { transactionId: transaction.id, extraction: serializeReceipt(updatedExtraction) };
  });

  await recordAuditEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: "receipt.confirmed_to_transaction",
    entityType: "receipt_extraction",
    entityId: extractionId,
    result: "SUCCESS",
    requestId,
    metadata: { transactionId: result.transactionId },
  });

  return result;
}

export async function rejectReceiptExtraction(
  workspaceId: string,
  ownerUserId: string,
  extractionId: string,
) {
  const existing = await db.receiptExtraction.findFirst({
    where: { id: extractionId, workspaceId, ownerUserId },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Receipt extraction not found.", 404);
  }
  const updated = await db.receiptExtraction.update({
    where: { id: extractionId },
    data: { status: "REJECTED", reviewedAt: new Date() },
    include: {
      document: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true } },
    },
  });
  return serializeReceipt(updated);
}
