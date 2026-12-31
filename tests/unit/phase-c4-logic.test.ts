import { describe, expect, it } from "vitest";
import {
  buildStarterTemplate,
  csvSafeCell,
  escapeHtml,
  renderArtifactExport,
  safeFileSlug,
} from "@/domains/create/renderers";
import { ARTIFACT_CATEGORY_LABELS } from "@/domains/create/schemas";

describe("Phase C4 Create Studio renderers & safety logic", () => {
  it("supports all 9 required artifact categories cleanly", () => {
    const keys = Object.keys(ARTIFACT_CATEGORY_LABELS);
    expect(keys).toHaveLength(9);
    for (const category of keys as Array<keyof typeof ARTIFACT_CATEGORY_LABELS>) {
      const text = buildStarterTemplate({
        title: "Test Draft",
        category,
        brief: "Brief summary",
        citations: [{ type: "note", id: "n1", title: "Source Note", href: "/knowledge" }],
      });
      expect(text.length).toBeGreaterThan(20);
    }
  });

  it("escapes XSS in HTML/PDF exports and neutralizes CSV formula injection", () => {
    expect(escapeHtml("<script>alert('x')</script>")).not.toContain("<script>");
    expect(csvSafeCell("=SUM(A1:A2)")).toBe(`"'=SUM(A1:A2)"`);
    expect(csvSafeCell("+cmd|' /C calc'")).toBe(`"'+cmd|' /C calc'"`);
    expect(safeFileSlug("Q1 Report / 2027!")).toBe("q1-report-2027");

    const html = renderArtifactExport({
      title: "Report <script>",
      category: "DOCUMENT_REPORT",
      content: "<img src=x onerror=alert(1)>",
      citations: [],
      format: "PRINTABLE_PDF_HTML",
    });
    const text = html.buffer.toString("utf8");
    expect(text).not.toContain("<script>");
    expect(text).not.toContain("<img src=x");
    expect(text).toContain("Save as PDF");

    const slides = renderArtifactExport({
      title: "Deck",
      category: "PRESENTATION",
      content: "# Slide 1: Intro\n- Point A\n\n# Slide 2: Next\n- Point B",
      citations: [],
      format: "JSON_SLIDES",
    });
    const deck = JSON.parse(slides.buffer.toString("utf8")) as { slideCount: number };
    expect(deck.slideCount).toBe(2);
  });
});
