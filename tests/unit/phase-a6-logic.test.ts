import { describe, expect, it } from "vitest";
import {
  WIDGET_IDS,
  buildDefaultDashboardLayout,
  normalizeDashboardLayout,
} from "@/domains/dashboard/widgets";

describe("Phase A6 dashboard widget layout logic", () => {
  it("builds default layout with all catalog widgets visible when no preferences are given", () => {
    const layout = buildDefaultDashboardLayout();
    expect(layout).toHaveLength(WIDGET_IDS.length);
    expect(layout.every((w) => w.visible)).toBe(true);
    expect(layout.map((w) => w.order)).toEqual(WIDGET_IDS.map((_, idx) => idx));
    expect(layout.find((w) => w.id === "greeting")?.size).toBe("wide");
    expect(layout.find((w) => w.id === "agenda")?.size).toBe("compact");
  });

  it("respects onboarding preferred widgets while keeping greeting, briefing, and quick actions visible", () => {
    const layout = buildDefaultDashboardLayout(["agenda", "habit_tracker"]);
    const byId = new Map(layout.map((w) => [w.id, w]));

    expect(byId.get("greeting")?.visible).toBe(true);
    expect(byId.get("daily_briefing")?.visible).toBe(true);
    expect(byId.get("quick_actions")?.visible).toBe(true);
    expect(byId.get("agenda")?.visible).toBe(true);
    expect(byId.get("habit_tracker")?.visible).toBe(true);
    expect(byId.get("recent_activity")?.visible).toBe(false);
    expect(byId.get("recent_notes")?.visible).toBe(false);
  });

  it("normalizes order, deduplicates ids, and appends missing catalog widgets as hidden", () => {
    const normalized = normalizeDashboardLayout([
      { id: "habit_tracker", visible: true, size: "wide", order: 5 },
      { id: "greeting", visible: true, size: "wide", order: 1 },
      { id: "habit_tracker", visible: false, size: "compact", order: 2 },
    ]);

    expect(normalized).toHaveLength(WIDGET_IDS.length);
    expect(normalized[0]?.id).toBe("greeting");
    expect(normalized[1]?.id).toBe("habit_tracker");
    // Lowest order entry wins during deduplication (order 2 beats order 5)
    expect(normalized[1]?.visible).toBe(false);
    expect(normalized[1]?.size).toBe("compact");
    expect(normalized.map((w) => w.order)).toEqual(WIDGET_IDS.map((_, idx) => idx));
    expect(normalized.find((w) => w.id === "recent_activity")?.visible).toBe(false);
  });

  it("falls back to default layout on malformed input or unknown widget ids", () => {
    const fromNull = normalizeDashboardLayout(null);
    expect(fromNull).toEqual(buildDefaultDashboardLayout());

    const fromUnknown = normalizeDashboardLayout([
      { id: "non_existent_widget", visible: true, size: "compact", order: 0 },
    ]);
    expect(fromUnknown).toEqual(buildDefaultDashboardLayout());
  });
});
