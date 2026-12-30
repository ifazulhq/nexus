import { inflateRawSync, inflateSync } from "node:zlib";

export const MAX_EXTRACTED_TEXT_CHARS = 200_000;
export const MAX_DECOMPRESSED_BYTES = 10 * 1024 * 1024; // 10 MB zip/zlib bomb cap
const MAX_ZIP_ENTRIES = 500;
const CHUNK_CHAR_TARGET = 1200;
const CHUNK_CHAR_OVERLAP = 150;

export interface ExtractionResult {
  status: "EXTRACTED" | "PARTIAL" | "UNAVAILABLE" | "OCR_REQUIRED" | "FAILED";
  text: string | null;
  note: string | null;
}

export interface TextChunk {
  chunkIndex: number;
  content: string;
  tokenEstimate: number;
  sectionLabel: string | null;
}

function cleanText(raw: string): string {
  return raw
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f]/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_EXTRACTED_TEXT_CHARS);
}

function decodeXmlEntities(xml: string): string {
  return xml
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Safely extracts `word/document.xml` from a DOCX ZIP buffer using strict size/entry/ratio guards
 * to defend against zip-bomb attacks.
 */
function extractDocxText(buffer: Buffer): ExtractionResult {
  let offset = 0;
  let entries = 0;
  let totalUncompressed = 0;
  let documentXml: string | null = null;

  while (offset + 30 <= buffer.length && entries < MAX_ZIP_ENTRIES) {
    const sig = buffer.readUInt32LE(offset);
    if (sig !== 0x04034b50) break; // Local file header signature
    entries++;

    const flags = buffer.readUInt16LE(offset + 6);
    const method = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const uncompressedSize = buffer.readUInt32LE(offset + 22);
    const nameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);

    // Reject streaming data descriptors without known sizes for safety
    if ((flags & 0x08) !== 0 && compressedSize === 0) {
      return {
        status: "UNAVAILABLE",
        text: null,
        note: "DOCX uses streaming zip descriptors; please re-save the document or upload as PDF/TXT.",
      };
    }

    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) {
      return { status: "FAILED", text: null, note: "Corrupted or truncated DOCX archive." };
    }

    if (uncompressedSize > MAX_DECOMPRESSED_BYTES) {
      return {
        status: "FAILED",
        text: null,
        note: "DOCX archive entry exceeds safe decompression limits.",
      };
    }

    const entryName = buffer.subarray(nameStart, nameStart + nameLen).toString("utf8");
    if (entryName === "word/document.xml") {
      const compressed = buffer.subarray(dataStart, dataEnd);
      if (compressedSize > 0 && uncompressedSize / compressedSize > 50) {
        return {
          status: "FAILED",
          text: null,
          note: "DOCX rejected due to suspicious compression ratio.",
        };
      }
      let out: Buffer;
      if (method === 0) {
        out = compressed;
      } else if (method === 8) {
        out = inflateRawSync(compressed, { maxOutputLength: MAX_DECOMPRESSED_BYTES });
      } else {
        return {
          status: "UNAVAILABLE",
          text: null,
          note: `Unsupported DOCX compression method (${method}).`,
        };
      }
      totalUncompressed += out.length;
      if (totalUncompressed > MAX_DECOMPRESSED_BYTES) {
        return {
          status: "FAILED",
          text: null,
          note: "DOCX exceeds safe total uncompressed size limit.",
        };
      }
      documentXml = out.toString("utf8");
      break;
    }

    offset = dataEnd;
  }

  if (!documentXml) {
    return {
      status: "UNAVAILABLE",
      text: null,
      note: "Could not locate word/document.xml inside DOCX archive.",
    };
  }

  const withBreaks = documentXml
    .replace(/<\/w:p>/g, "\n")
    .replace(/<w:br[^>]*\/>/g, "\n")
    .replace(/<w:tab[^>]*\/>/g, "\t")
    .replace(/<[^>]+>/g, "");
  const cleaned = cleanText(decodeXmlEntities(withBreaks));

  if (!cleaned) {
    return {
      status: "UNAVAILABLE",
      text: null,
      note: "No readable text found inside DOCX document.",
    };
  }

  return { status: "EXTRACTED", text: cleaned, note: null };
}

function unescapePdfLiteral(str: string): string {
  return str
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\");
}

function extractTextTokensFromPdfStream(streamText: string): string[] {
  const tokens: string[] = [];
  // Simple literal string tokens inside Tj / TJ operators
  const parenRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
  let match: RegExpExecArray | null;
  while ((match = parenRe.exec(streamText)) !== null) {
    const t = unescapePdfLiteral(match[1] ?? "");
    if (t.trim()) tokens.push(t);
  }
  const arrayRe = /\[([^\]]*)\]\s*TJ/g;
  while ((match = arrayRe.exec(streamText)) !== null) {
    const inner = match[1] ?? "";
    const parts: string[] = [];
    const litRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
    let lit: RegExpExecArray | null;
    while ((lit = litRe.exec(inner)) !== null) {
      parts.push(unescapePdfLiteral(lit[1] ?? ""));
    }
    const joined = parts.join("");
    if (joined.trim()) tokens.push(joined);
  }
  return tokens;
}

/**
 * Bounded PDF text extractor (plain + FlateDecode streams with strict decompression limits).
 * Honestly returns UNAVAILABLE for scanned/image-only or CMap-encoded PDFs.
 */
function extractPdfText(buffer: Buffer): ExtractionResult {
  const latin = buffer.toString("latin1");
  const fragments: string[] = [];
  let decompressedBytes = 0;

  let cursor = 0;
  while (cursor < latin.length) {
    const streamIdx = latin.indexOf("stream", cursor);
    if (streamIdx === -1) break;
    const endIdx = latin.indexOf("endstream", streamIdx + 6);
    if (endIdx === -1) break;

    let dataStart = streamIdx + 6;
    if (latin[dataStart] === "\r" && latin[dataStart + 1] === "\n") dataStart += 2;
    else if (latin[dataStart] === "\n" || latin[dataStart] === "\r") dataStart += 1;

    let dataEnd = endIdx;
    if (latin[dataEnd - 2] === "\r" && latin[dataEnd - 1] === "\n") dataEnd -= 2;
    else if (latin[dataEnd - 1] === "\n" || latin[dataEnd - 1] === "\r") dataEnd -= 1;

    const dictSlice = latin.slice(Math.max(0, streamIdx - 256), streamIdx);
    const rawSlice = buffer.subarray(dataStart, Math.max(dataStart, dataEnd));
    let decoded = "";

    if (dictSlice.includes("/FlateDecode") && rawSlice.length > 0) {
      try {
        const remaining = MAX_DECOMPRESSED_BYTES - decompressedBytes;
        if (remaining <= 0) break;
        const inflated = inflateSync(rawSlice, { maxOutputLength: remaining });
        decompressedBytes += inflated.length;
        decoded = inflated.toString("latin1");
      } catch {
        // Non-standard stream or exceeded cap — skip cleanly
      }
    } else if (!dictSlice.includes("/Filter")) {
      decoded = rawSlice.toString("latin1");
    }

    if (decoded.includes("Tj") || decoded.includes("TJ")) {
      fragments.push(...extractTextTokensFromPdfStream(decoded));
    }

    cursor = endIdx + 9;
    if (fragments.join(" ").length >= MAX_EXTRACTED_TEXT_CHARS) break;
  }

  const cleaned = cleanText(fragments.join("\n"));
  if (!cleaned) {
    return {
      status: "UNAVAILABLE",
      text: null,
      note: "No plain text stream detected in PDF (may be scanned or font-encoded). Manual review or OCR provider required.",
    };
  }
  return {
    status: "PARTIAL",
    text: cleaned,
    note: "Basic PDF text extraction completed. Verify formatting against the original PDF.",
  };
}

export function extractDocumentText(buffer: Buffer, mimeType: string): ExtractionResult {
  try {
    if (mimeType === "text/plain" || mimeType === "text/markdown" || mimeType === "text/csv") {
      const text = cleanText(buffer.toString("utf8"));
      if (!text) {
        return { status: "UNAVAILABLE", text: null, note: "File contains no readable text." };
      }
      return { status: "EXTRACTED", text, note: null };
    }

    if (mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
      return extractDocxText(buffer);
    }

    if (mimeType === "application/pdf") {
      return extractPdfText(buffer);
    }

    if (mimeType.startsWith("image/")) {
      return {
        status: "OCR_REQUIRED",
        text: null,
        note: "Image stored securely. OCR provider is not configured — enter fields manually if this is a receipt.",
      };
    }

    return {
      status: "UNAVAILABLE",
      text: null,
      note: `Text extraction not supported for ${mimeType}.`,
    };
  } catch {
    return {
      status: "FAILED",
      text: null,
      note: "Text extraction failed safely without affecting the stored file.",
    };
  }
}

/**
 * Splits extracted plain text into overlapping chunks ready for Phase B3 Search and Phase B4 RAG embeddings.
 */
export function buildDocumentChunks(text: string): TextChunk[] {
  const normalized = text.trim();
  if (!normalized) return [];

  const chunks: TextChunk[] = [];
  let start = 0;
  let index = 0;

  while (start < normalized.length && index < 200) {
    let end = Math.min(normalized.length, start + CHUNK_CHAR_TARGET);
    if (end < normalized.length) {
      const paraBreak = normalized.lastIndexOf("\n\n", end);
      const lineBreak = normalized.lastIndexOf("\n", end);
      const spaceBreak = normalized.lastIndexOf(" ", end);
      if (paraBreak > start + 400) end = paraBreak;
      else if (lineBreak > start + 400) end = lineBreak;
      else if (spaceBreak > start + 400) end = spaceBreak;
    }

    const content = normalized.slice(start, end).trim();
    if (content) {
      chunks.push({
        chunkIndex: index,
        content,
        tokenEstimate: Math.max(1, Math.ceil(content.length / 4)),
        sectionLabel: `Section ${index + 1}`,
      });
      index++;
    }

    if (end >= normalized.length) break;
    start = Math.max(end - CHUNK_CHAR_OVERLAP, start + 1);
  }

  return chunks;
}
