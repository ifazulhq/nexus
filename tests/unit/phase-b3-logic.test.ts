import { describe, expect, it } from "vitest";
import {
  buildSearchSnippet,
  scoreSearchMatch,
  splitHighlightParts,
  trigramSimilarity,
} from "@/domains/search/logic";

describe("Phase B3 search scoring, fuzzy matching, snippet & safe highlighting", () => {
  it("ranks exact > prefix > substring > body and supports trigram typo fallback", () => {
    const exact = scoreSearchMatch("budget", "Budget", "");
    const prefix = scoreSearchMatch("budget", "Budgeting plan", "");
    const substr = scoreSearchMatch("budget", "Annual budget review", "");
    const bodyOnly = scoreSearchMatch("budget", "Notes", "Discussed the budget yesterday");
    const fuzzy = scoreSearchMatch("grocries", "Monthly Groceries", "");
    const miss = scoreSearchMatch("astronaut", "Weekly groceries", "Buy milk and eggs");

    expect(exact).toBeGreaterThan(prefix);
    expect(prefix).toBeGreaterThan(substr);
    expect(substr).toBeGreaterThan(bodyOnly);
    expect(bodyOnly).toBeGreaterThan(0);
    expect(fuzzy).toBeGreaterThan(0);
    expect(miss).toBe(0);
    expect(trigramSimilarity("grocries", "groceries")).toBeGreaterThan(0.34);
  });

  it("centers plain-text snippets around the first match with clean ellipsis", () => {
    const text = "x".repeat(120) + " quarterlytaxdeadline " + "y".repeat(120);
    const snippet = buildSearchSnippet(text, "quarterlytaxdeadline", 80);
    expect(snippet).toContain("quarterlytaxdeadline");
    expect(snippet.startsWith("…")).toBe(true);
    expect(snippet.endsWith("…")).toBe(true);
  });

  it("splits highlight segments safely and escapes regex metacharacters", () => {
    const parts = splitHighlightParts("Review C++ (draft) [v2]", "c++ (draft)");
    expect(parts.some((p) => p.match && p.text.toLowerCase() === "c++")).toBe(true);
    expect(parts.some((p) => p.match && p.text.toLowerCase() === "(draft)")).toBe(true);
    expect(parts.map((p) => p.text).join("")).toBe("Review C++ (draft) [v2]");

    // HTML-like content stays plain text tokens (zero script interpretation)
    const xss = splitHighlightParts("<script>alert(1)</script>", "alert");
    expect(xss.map((p) => p.text).join("")).toBe("<script>alert(1)</script>");
  });
});
