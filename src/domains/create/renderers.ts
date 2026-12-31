import type { ArtifactCategoryValue, ExportFormatValue } from "./schemas";

export interface ArtifactCitation {
  type: string;
  id: string;
  title: string;
  href: string;
}

export function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) in exported CSV cells.
 */
export function csvSafeCell(value: string): string {
  const needsPrefix = /^[=+\-@\t\r]/.test(value);
  const safe = needsPrefix ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function safeFileSlug(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return cleaned || "nexus-artifact";
}

export function buildStarterTemplate(input: {
  title: string;
  category: ArtifactCategoryValue;
  brief: string;
  citations: ArtifactCitation[];
}): string {
  const contextLine = input.brief.trim()
    ? `**Brief:** ${input.brief.trim()}`
    : "**Brief:** Draft prepared from authorized workspace records.";
  const sourceBlock =
    input.citations.length > 0
      ? input.citations.map((c) => `- ${c.type}: ${c.title} (${c.href})`).join("\n")
      : "- No external or workspace citations attached yet — verify facts before sharing.";

  switch (input.category) {
    case "SPREADSHEET":
      return [
        "Section,Item,Status,Owner,Notes",
        `${input.title},Primary deliverable,Draft,Me,${input.brief.trim() || "Review required"}`,
        "Follow-up,Verify source figures,Pending,Me,Confirm against workspace records",
      ].join("\n");

    case "PRESENTATION":
      return [
        `# Slide 1: ${input.title}`,
        contextLine,
        "",
        "# Slide 2: Current Context & Key Facts",
        "- Replace with verified workspace highlights.",
        "",
        "# Slide 3: Decisions & Next Actions",
        "- Action 1 (Owner / Target date)",
        "- Action 2 (Owner / Target date)",
        "",
        "# Slide 4: Sources",
        sourceBlock,
      ].join("\n");

    case "EMAIL_MESSAGE":
      return [
        `Subject: ${input.title}`,
        "",
        "Hi [Recipient],",
        "",
        input.brief.trim() || "[Draft message body here — review before sending.]",
        "",
        "Best regards,",
        "[Your Name]",
        "",
        "---",
        "*Draft only — NEXUS never sends emails automatically without explicit approval.*",
      ].join("\n");

    case "MEETING_MINUTES":
      return [
        `# ${input.title}`,
        contextLine,
        "",
        "## Agenda",
        "1. Check-in & goals",
        "2. Core discussion topics",
        "3. Action items & owners",
        "",
        "## Decisions",
        "- [Record agreed decisions]",
        "",
        "## Action Items",
        "- [ ] [Owner] Follow-up task — [Due date]",
        "",
        "## Sources",
        sourceBlock,
      ].join("\n");

    case "STUDY_MATERIAL":
      return [
        `# ${input.title}`,
        contextLine,
        "",
        "## Core Concepts",
        "- Concept 1: [Key definition & example]",
        "- Concept 2: [Key definition & example]",
        "",
        "## Practice Questions",
        "1. [Question to test recall]",
        "2. [Application scenario]",
        "",
        "## References",
        sourceBlock,
      ].join("\n");

    case "TRAVEL_PLAN":
      return [
        `# ${input.title}`,
        contextLine,
        "",
        "## Itinerary Outline",
        "- Day 1: Arrival & check-in",
        "- Day 2: Core activities",
        "- Day 3: Return / departure",
        "",
        "## Packing & Documents Checklist",
        "- [ ] ID / Passport (verify validity)",
        "- [ ] Tickets / confirmations",
        "",
        "## Notes",
        "*Prices and bookings are user-managed; NEXUS never books travel automatically.*",
      ].join("\n");

    case "PDF_DOCUMENT":
    case "PERSONAL_REPORT":
    case "DOCUMENT_REPORT":
    default:
      return [
        `# ${input.title}`,
        contextLine,
        "",
        "## Executive Summary",
        "Summarize verified facts and key takeaways here.",
        "",
        "## Details",
        "- Point 1",
        "- Point 2",
        "",
        "## Next Steps",
        "- [ ] Review draft and verify all claims before sharing or exporting.",
        "",
        "## Source References",
        sourceBlock,
      ].join("\n");
  }
}

export interface RenderedExport {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}

export function renderArtifactExport(input: {
  title: string;
  category: ArtifactCategoryValue;
  content: string;
  citations: ArtifactCitation[];
  format: ExportFormatValue;
}): RenderedExport {
  const slug = safeFileSlug(input.title);

  switch (input.format) {
    case "MARKDOWN": {
      const cites =
        input.citations.length > 0
          ? `\n\n---\n## References\n${input.citations.map((c) => `- [${c.type}] ${c.title}`).join("\n")}\n`
          : "";
      const body = `${input.content}${cites}`;
      return {
        fileName: `${slug}.md`,
        mimeType: "text/markdown; charset=utf-8",
        buffer: Buffer.from(body, "utf8"),
      };
    }

    case "CSV": {
      const lines = input.content
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      const csvRows =
        input.category === "SPREADSHEET"
          ? lines.map((line) =>
              line
                .split(",")
                .map((cell) => csvSafeCell(cell.trim()))
                .join(","),
            )
          : [
              [csvSafeCell("Line"), csvSafeCell("Content")].join(","),
              ...lines.map((line, i) => [csvSafeCell(String(i + 1)), csvSafeCell(line)].join(",")),
            ];
      return {
        fileName: `${slug}.csv`,
        mimeType: "text/csv; charset=utf-8",
        buffer: Buffer.from(csvRows.join("\r\n"), "utf8"),
      };
    }

    case "JSON_SLIDES": {
      const slides = input.content
        .split(/\n(?=#\s+)/)
        .map((chunk) => chunk.trim())
        .filter(Boolean)
        .map((chunk, idx) => {
          const lines = chunk.split(/\r?\n/);
          const heading = lines[0]?.replace(/^#+\s*/, "").trim() || `Slide ${idx + 1}`;
          const bullets = lines
            .slice(1)
            .map((l) => l.replace(/^[-*]\s*/, "").trim())
            .filter(Boolean);
          return { index: idx + 1, heading, bullets };
        });
      const deck = JSON.stringify(
        {
          title: input.title,
          category: input.category,
          exportedAt: new Date().toISOString(),
          slideCount: slides.length,
          slides,
          citations: input.citations,
        },
        null,
        2,
      );
      return {
        fileName: `${slug}-slides.json`,
        mimeType: "application/json; charset=utf-8",
        buffer: Buffer.from(deck, "utf8"),
      };
    }

    case "PRINTABLE_PDF_HTML":
    case "HTML": {
      const escapedTitle = escapeHtml(input.title);
      const escapedBody = escapeHtml(input.content)
        .split(/\r?\n/)
        .map((line) => `<p>${line || "&nbsp;"}</p>`)
        .join("\n");
      const citeHtml =
        input.citations.length > 0
          ? `<section><h2>Source References</h2><ul>${input.citations.map((c) => `<li><strong>${escapeHtml(c.type)}:</strong> ${escapeHtml(c.title)}</li>`).join("")}</ul></section>`
          : "";
      const printCss =
        input.format === "PRINTABLE_PDF_HTML"
          ? "@media print { body { margin: 16mm; } .print-note { display: none; } }"
          : "";
      const printNote =
        input.format === "PRINTABLE_PDF_HTML"
          ? `<p class="print-note" style="font-size:12px;color:#555;border:1px solid #ddd;padding:8px;border-radius:6px;">Open this file in your browser and choose <strong>Print &rarr; Save as PDF</strong> to create a PDF copy.</p>`
          : "";
      const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapedTitle}</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:760px;margin:40px auto;padding:0 20px;line-height:1.55;color:#17191f;}h1{border-bottom:1px solid #e8ebf0;padding-bottom:8px;}p{margin:6px 0;} ${printCss}</style></head><body>${printNote}<h1>${escapedTitle}</h1>${escapedBody}${citeHtml}</body></html>`;
      return {
        fileName: input.format === "PRINTABLE_PDF_HTML" ? `${slug}-printable.html` : `${slug}.html`,
        mimeType: "text/html; charset=utf-8",
        buffer: Buffer.from(html, "utf8"),
      };
    }
  }
}
