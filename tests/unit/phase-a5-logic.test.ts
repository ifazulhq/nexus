import { describe, expect, it } from "vitest";
import {
  buildNoteSnippet,
  extractPlainText,
  sanitizeNoteDocument,
  sanitizeNoteUrl,
  type NoteDocument,
} from "@/domains/knowledge/content";

describe("Knowledge URL sanitization (XSS defense)", () => {
  it("allows https, http, and relative paths", () => {
    expect(sanitizeNoteUrl("https://example.com/docs")).toBe("https://example.com/docs");
    expect(sanitizeNoteUrl("http://localhost:3000/a")).toBe("http://localhost:3000/a");
    expect(sanitizeNoteUrl("/tasks")).toBe("/tasks");
  });

  it("blocks javascript:, data:, vbscript:, and protocol-relative URLs", () => {
    expect(sanitizeNoteUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeNoteUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(sanitizeNoteUrl("vbscript:msgbox(1)")).toBeNull();
    expect(sanitizeNoteUrl("//evil.example/x")).toBeNull();
  });
});

describe("Note document indexing & sanitization", () => {
  const sampleDoc: NoteDocument = {
    version: 1,
    blocks: [
      { id: "1", type: "heading", level: 1, text: "Architecture Notes" },
      { id: "2", type: "paragraph", text: "Modular monolith with PostgreSQL." },
      { id: "3", type: "checklist", items: [{ id: "c1", text: "Ship Phase A5", checked: true }] },
      {
        id: "4",
        type: "table",
        rows: [
          ["Key", "Value"],
          ["DB", "Postgres"],
        ],
      },
      { id: "5", type: "code", language: "ts", code: "const x = 42;" },
      { id: "6", type: "link", label: "Unsafe", url: "javascript:alert(1)" },
      { id: "7", type: "image", alt: "Diagram", url: "https://example.com/arch.png" },
    ],
  };

  it("strips unsafe URLs while preserving valid URLs", () => {
    const safe = sanitizeNoteDocument(sampleDoc);
    const link = safe.blocks.find((b) => b.type === "link");
    const img = safe.blocks.find((b) => b.type === "image");
    expect(link && link.type === "link" ? link.url : null).toBe("");
    expect(img && img.type === "image" ? img.url : null).toBe("https://example.com/arch.png");
  });

  it("flattens all block types into searchable plain text and builds snippets", () => {
    const text = extractPlainText(sampleDoc);
    expect(text).toContain("Architecture Notes");
    expect(text).toContain("PostgreSQL");
    expect(text).toContain("Ship Phase A5");
    expect(text).toContain("const x = 42;");
    expect(buildNoteSnippet(text, "PostgreSQL")).toContain("PostgreSQL");
  });
});
