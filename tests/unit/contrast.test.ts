import { describe, expect, it } from "vitest";
import { getContrastRatio } from "@/lib/accessibility/contrast";

describe("NEXUS Pearl colour contrast (WCAG 2.2 AA)", () => {
  it("meets AA (>= 4.5:1) for primary and secondary body text on pure white", () => {
    expect(getContrastRatio("#17191f", "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio("#5b6270", "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio("#6c7380", "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });

  it("meets AA (>= 4.5:1) for solid primary and destructive buttons", () => {
    expect(getContrastRatio("#ffffff", "#3f5be4")).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio("#ffffff", "#314bd1")).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio("#ffffff", "#c93b3b")).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio("#ffffff", "#ae2f2f")).toBeGreaterThanOrEqual(4.5);
  });

  it("meets AA (>= 4.5:1) for semantic badge text on soft surfaces", () => {
    expect(getContrastRatio("#314bd1", "#eef2ff")).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio("#6d28d9", "#f5f3ff")).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio("#0f7662", "#ecfdf8")).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio("#945d0e", "#fff8eb")).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio("#ae2f2f", "#fef2f2")).toBeGreaterThanOrEqual(4.5);
  });
});
