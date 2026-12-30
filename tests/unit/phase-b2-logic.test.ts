import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LocalPrivateStorageAdapter, assertSafeStorageKey } from "@/lib/storage/local";
import { signDownloadToken, verifyDownloadToken } from "@/lib/storage/signing";
import {
  MAX_DOCUMENT_BYTES,
  sanitizeDisplayFilename,
  validateUploadedFile,
} from "@/domains/documents/validation";
import { buildDocumentChunks, extractDocumentText } from "@/domains/documents/extractor";

const VALID_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const VALID_PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF", "latin1");

describe("Phase B2 file validation, safe storage & signed download tokens", () => {
  it("accepts valid magic-byte matched files and sanitizes display filenames", () => {
    const png = validateUploadedFile({
      workspaceId: "ws_123",
      fileName: "../../receipt.png",
      buffer: VALID_PNG,
    });
    expect(png.originalName).toBe("receipt.png");
    expect(png.mimeType).toBe("image/png");
    expect(png.storageKey).toMatch(/^ws_123\/[0-9a-f-]+\.bin$/);

    const txt = validateUploadedFile({
      workspaceId: "ws_123",
      fileName: "notes.txt",
      buffer: Buffer.from("Hello NEXUS document world"),
    });
    expect(txt.mimeType).toBe("text/plain");
  });

  it("rejects spoofed MIME/magic bytes, blocked extensions, empty files, and oversize files", () => {
    expect(() =>
      validateUploadedFile({
        workspaceId: "ws_1",
        fileName: "fake.png",
        buffer: Buffer.from("not actually a png"),
      }),
    ).toThrow(/signature/i);

    expect(() =>
      validateUploadedFile({
        workspaceId: "ws_1",
        fileName: "disguised.txt",
        buffer: Buffer.from([0x4d, 0x5a, 0x90, 0x00]),
      }),
    ).toThrow(/signature/i);

    expect(() =>
      validateUploadedFile({
        workspaceId: "ws_1",
        fileName: "payload.svg",
        buffer: Buffer.from("<svg><script>alert(1)</script></svg>"),
      }),
    ).toThrow(/Unsupported/i);

    expect(() =>
      validateUploadedFile({
        workspaceId: "ws_1",
        fileName: "empty.txt",
        buffer: Buffer.alloc(0),
      }),
    ).toThrow(/empty/i);

    expect(() =>
      validateUploadedFile({
        workspaceId: "ws_1",
        fileName: "huge.txt",
        buffer: Buffer.alloc(MAX_DOCUMENT_BYTES + 1, 0x41),
      }),
    ).toThrow(/maximum allowed size/i);

    expect(sanitizeDisplayFilename("..\\..\\secret:file?.pdf")).toBe("secret_file_.pdf");
  });

  it("blocks path traversal in storage keys and forbids root inside public/", () => {
    expect(() => assertSafeStorageKey("../escape.bin")).toThrow();
    expect(() => assertSafeStorageKey("ws/../../etc.bin")).toThrow();
    expect(() => assertSafeStorageKey("ws/file.txt")).toThrow();
    expect(() => assertSafeStorageKey("/abs/path.bin")).toThrow();

    expect(
      () => new LocalPrivateStorageAdapter(path.resolve(process.cwd(), "public", "uploads")),
    ).toThrow(/outside public/i);

    const tmp = mkdtempSync(path.join(os.tmpdir(), "nexus-storage-unit-"));
    try {
      const adapter = new LocalPrivateStorageAdapter(tmp);
      expect(adapter.driver).toBe("local");
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("verifies HMAC signed download tokens and rejects expired or tampered tokens", () => {
    const now = 1_700_000_000_000;
    const { exp, sig } = signDownloadToken({
      documentId: "doc1",
      userId: "u1",
      workspaceId: "ws1",
      ttlSeconds: 300,
      nowMs: now,
    });

    expect(
      verifyDownloadToken({
        documentId: "doc1",
        userId: "u1",
        workspaceId: "ws1",
        expRaw: String(exp),
        sigRaw: sig,
        nowMs: now + 60_000,
      }),
    ).toBe(true);

    // Expired
    expect(
      verifyDownloadToken({
        documentId: "doc1",
        userId: "u1",
        workspaceId: "ws1",
        expRaw: String(exp),
        sigRaw: sig,
        nowMs: now + 301_000,
      }),
    ).toBe(false);

    // Cross-user reuse rejected
    expect(
      verifyDownloadToken({
        documentId: "doc1",
        userId: "u2",
        workspaceId: "ws1",
        expRaw: String(exp),
        sigRaw: sig,
        nowMs: now,
      }),
    ).toBe(false);
  });
});

describe("Phase B2 isolated text extraction & chunking", () => {
  it("extracts text/plain cleanly, flags images as OCR_REQUIRED, and handles plain PDFs honestly", () => {
    const txt = extractDocumentText(Buffer.from("Line one\n\nLine two"), "text/plain");
    expect(txt.status).toBe("EXTRACTED");
    expect(txt.text).toContain("Line one");

    const img = extractDocumentText(VALID_PNG, "image/png");
    expect(img.status).toBe("OCR_REQUIRED");
    expect(img.text).toBeNull();
    expect(img.note).toMatch(/OCR provider is not configured/i);

    const pdf = extractDocumentText(VALID_PDF, "application/pdf");
    expect(pdf.status).toBe("UNAVAILABLE");
  });

  it("chunks long text into bounded overlapping segments with token estimates", () => {
    const longText = Array.from(
      { length: 12 },
      (_, i) => `Paragraph ${i + 1}: ` + "word ".repeat(50),
    ).join("\n\n");
    const chunks = buildDocumentChunks(longText);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0]?.chunkIndex).toBe(0);
    expect(chunks[0]?.tokenEstimate).toBeGreaterThan(0);
  });
});
