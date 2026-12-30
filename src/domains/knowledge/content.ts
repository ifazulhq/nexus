import { z } from "zod";

/**
 * Safe URL sanitizer for links and images embedded in notes.
 * Permits only http:, https:, and single-leading-slash relative paths.
 * Explicitly blocks javascript:, data:, vbscript:, and protocol-relative URLs.
 */
export function sanitizeNoteUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.includes("\\")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

const checklistItemSchema = z.object({
  id: z.string().min(1).max(64),
  text: z.string().max(1000),
  checked: z.boolean(),
});

export const noteBlockSchema = z.discriminatedUnion("type", [
  z.object({
    id: z.string().min(1).max(64),
    type: z.literal("heading"),
    level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    text: z.string().max(500),
  }),
  z.object({
    id: z.string().min(1).max(64),
    type: z.literal("paragraph"),
    text: z.string().max(10_000),
  }),
  z.object({
    id: z.string().min(1).max(64),
    type: z.literal("bullet_list"),
    items: z.array(z.string().max(1000)).max(200),
  }),
  z.object({
    id: z.string().min(1).max(64),
    type: z.literal("ordered_list"),
    items: z.array(z.string().max(1000)).max(200),
  }),
  z.object({
    id: z.string().min(1).max(64),
    type: z.literal("checklist"),
    items: z.array(checklistItemSchema).max(200),
  }),
  z.object({
    id: z.string().min(1).max(64),
    type: z.literal("code"),
    language: z.string().max(40).default("text"),
    code: z.string().max(25_000),
  }),
  z.object({
    id: z.string().min(1).max(64),
    type: z.literal("table"),
    rows: z
      .array(z.array(z.string().max(500)).min(1).max(12))
      .min(1)
      .max(50),
  }),
  z.object({
    id: z.string().min(1).max(64),
    type: z.literal("link"),
    label: z.string().max(300),
    url: z.string().max(2000),
  }),
  z.object({
    id: z.string().min(1).max(64),
    type: z.literal("image"),
    alt: z.string().max(300),
    url: z.string().max(2000),
  }),
]);

export const noteDocumentSchema = z.object({
  version: z.literal(1),
  blocks: z.array(noteBlockSchema).max(500),
});

export type NoteBlock = z.infer<typeof noteBlockSchema>;
export type NoteDocument = z.infer<typeof noteDocumentSchema>;

export function createDefaultNoteDocument(): NoteDocument {
  return {
    version: 1,
    blocks: [
      {
        id: "blk-initial",
        type: "paragraph",
        text: "",
      },
    ],
  };
}

/**
 * Extracts normalized plain text from a structured note document for search indexing.
 */
export function extractPlainText(doc: NoteDocument): string {
  const parts: string[] = [];
  for (const block of doc.blocks) {
    switch (block.type) {
      case "heading":
      case "paragraph":
        if (block.text.trim()) parts.push(block.text.trim());
        break;
      case "bullet_list":
      case "ordered_list":
        for (const item of block.items) {
          if (item.trim()) parts.push(item.trim());
        }
        break;
      case "checklist":
        for (const item of block.items) {
          if (item.text.trim()) parts.push(item.text.trim());
        }
        break;
      case "code":
        if (block.code.trim()) parts.push(block.code.trim());
        break;
      case "table":
        for (const row of block.rows) {
          for (const cell of row) {
            if (cell.trim()) parts.push(cell.trim());
          }
        }
        break;
      case "link":
        if (block.label.trim()) parts.push(block.label.trim());
        break;
      case "image":
        if (block.alt.trim()) parts.push(block.alt.trim());
        break;
    }
  }
  return parts.join("\n").slice(0, 100_000);
}

/**
 * Sanitizes URL fields inside link and image blocks before persistence.
 */
export function sanitizeNoteDocument(doc: NoteDocument): NoteDocument {
  return {
    version: 1,
    blocks: doc.blocks.map((block) => {
      if (block.type === "link" || block.type === "image") {
        return {
          ...block,
          url: sanitizeNoteUrl(block.url) ?? "",
        };
      }
      return block;
    }),
  };
}

export function buildNoteSnippet(plainText: string, query?: string): string {
  const clean = plainText.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (!query || !query.trim()) {
    return clean.slice(0, 140);
  }
  const idx = clean.toLowerCase().indexOf(query.trim().toLowerCase());
  if (idx < 0) return clean.slice(0, 140);
  const start = Math.max(0, idx - 30);
  const end = Math.min(clean.length, idx + query.trim().length + 90);
  return `${start > 0 ? "…" : ""}${clean.slice(start, end)}${end < clean.length ? "…" : ""}`;
}
