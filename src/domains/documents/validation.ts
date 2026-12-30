import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { AppError } from "@/lib/api/response";

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_EXTENSIONS: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".csv": "text/csv",
};

const BLOCKED_BINARY_SIGNATURES: ReadonlyArray<number[]> = [
  [0x4d, 0x5a], // PE / Windows EXE/DLL (MZ)
  [0x7f, 0x45, 0x4c, 0x46], // ELF
  [0xfe, 0xed, 0xfa, 0xce], // Mach-O 32
  [0xfe, 0xed, 0xfa, 0xcf], // Mach-O 64
  [0xcf, 0xfa, 0xed, 0xfe], // Mach-O reverse
  [0x25, 0x50, 0x44, 0x46], // PDF disguised as .txt
];

function startsWithBytes(buf: Buffer, sig: number[], offset: number = 0): boolean {
  if (buf.length < offset + sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (buf[offset + i] !== sig[i]) return false;
  }
  return true;
}

export function sanitizeDisplayFilename(rawName: string): string {
  const base = path.basename(rawName.replace(/\\/g, "/"));
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "_").trim();
  return (cleaned || "document").slice(0, 160);
}

export interface ValidatedUpload {
  originalName: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
  storageKey: string;
}

/**
 * Validates file size, extension allowlist, AND magic-byte signature so spoofed MIME/extensions are rejected.
 */
export function validateUploadedFile(input: {
  workspaceId: string;
  fileName: string;
  declaredMime?: string | null;
  buffer: Buffer;
}): ValidatedUpload {
  const originalName = sanitizeDisplayFilename(input.fileName);
  const ext = path.extname(originalName).toLowerCase();
  const canonicalMime = ALLOWED_EXTENSIONS[ext];

  if (!canonicalMime) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Unsupported file type "${ext || "unknown"}". Allowed: PDF, PNG, JPG, WEBP, DOCX, TXT, MD, CSV.`,
      400,
    );
  }

  if (input.buffer.length === 0) {
    throw new AppError("VALIDATION_ERROR", "Uploaded file is empty.", 400);
  }
  if (input.buffer.length > MAX_DOCUMENT_BYTES) {
    throw new AppError(
      "VALIDATION_ERROR",
      `File exceeds the maximum allowed size of ${Math.round(MAX_DOCUMENT_BYTES / (1024 * 1024))} MB.`,
      400,
    );
  }

  const buf = input.buffer;

  // Enforce strict magic bytes per extension
  let magicValid = false;
  if (ext === ".pdf") {
    magicValid = startsWithBytes(buf, [0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
  } else if (ext === ".png") {
    magicValid = startsWithBytes(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  } else if (ext === ".jpg" || ext === ".jpeg") {
    magicValid = startsWithBytes(buf, [0xff, 0xd8, 0xff]);
  } else if (ext === ".webp") {
    magicValid =
      startsWithBytes(buf, [0x52, 0x49, 0x46, 0x46], 0) &&
      startsWithBytes(buf, [0x57, 0x45, 0x42, 0x50], 8);
  } else if (ext === ".docx") {
    // ZIP container header (PK\x03\x04)
    magicValid = startsWithBytes(buf, [0x50, 0x4b, 0x03, 0x04]);
  } else if (ext === ".txt" || ext === ".md" || ext === ".csv") {
    // Reject NUL bytes and disguised binary executables/PDFs
    const hasNull = buf.subarray(0, Math.min(buf.length, 4096)).includes(0x00);
    const hasBlockedSig = BLOCKED_BINARY_SIGNATURES.some((sig) => startsWithBytes(buf, sig));
    magicValid = !hasNull && !hasBlockedSig;
  }

  if (!magicValid) {
    throw new AppError(
      "VALIDATION_ERROR",
      `File content does not match the "${ext}" extension signature.`,
      400,
    );
  }

  const checksum = createHash("sha256").update(buf).digest("hex");
  const safeWs = input.workspaceId.replace(/[^a-zA-Z0-9_-]/g, "");
  const storageKey = `${safeWs}/${randomUUID()}.bin`;

  return {
    originalName,
    extension: ext,
    mimeType: canonicalMime,
    sizeBytes: buf.length,
    checksum,
    storageKey,
  };
}
