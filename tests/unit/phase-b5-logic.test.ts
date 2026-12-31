import { describe, expect, it } from "vitest";
import {
  buildDailyDateBuckets,
  calculateCompletionRate,
  detectUnusualExpenses,
  resolveAnalyticsWindow,
} from "@/domains/analytics/logic";

describe("Phase B5 analytics calculations & outlier detection", () => {
  it("resolves 7d/30d/90d UTC windows and builds consecutive daily buckets", () => {
    const now = new Date("2026-12-31T10:00:00.000Z");
    const w7 = resolveAnalyticsWindow("7d", now);
    expect(w7.key).toBe("7d");
    expect(w7.days).toBe(7);
    expect(buildDailyDateBuckets(w7.startUtc, w7.days)).toHaveLength(7);

    expect(resolveAnalyticsWindow("invalid", now).key).toBe("30d");
    expect(resolveAnalyticsWindow("90d", now).days).toBe(90);
  });

  it("reports explicit denominators and handles zero eligible tasks honestly", () => {
    expect(calculateCompletionRate(0, 0)).toEqual({
      percent: null,
      denominatorLabel: "0 eligible tasks in window",
    });
    const res = calculateCompletionRate(3, 4);
    expect(res.percent).toBe(75);
    expect(res.denominatorLabel).toBe("3 completed of 4 eligible tasks");
  });

  it("detects >=2x mean outliers per currency without mixing currencies and skips small samples", () => {
    const now = new Date("2026-12-20T00:00:00.000Z");
    const flags = detectUnusualExpenses([
      { id: "1", merchant: "Coffee", currency: "USD", amount: "10.00", occurredAt: now },
      { id: "2", merchant: "Lunch", currency: "USD", amount: "10.00", occurredAt: now },
      { id: "3", merchant: "Flight", currency: "USD", amount: "200.00", occurredAt: now },
      // Only 2 INR entries -> must NOT flag small sample!
      { id: "4", merchant: "Tea", currency: "INR", amount: "50.00", occurredAt: now },
      { id: "5", merchant: "Laptop", currency: "INR", amount: "50000.00", occurredAt: now },
    ]);

    expect(flags).toHaveLength(1);
    expect(flags[0]?.transactionId).toBe("3");
    expect(flags[0]?.currency).toBe("USD");
    expect(flags[0]?.caveat).toMatch(/Not financial advice/i);
  });
});
