import { describe, expect, it } from "vitest";
import { computeNextSm2 } from "@/domains/learning/sm2";

describe("SM-2 spaced-repetition scheduler", () => {
  const baseTime = new Date("2027-01-01T00:00:00.000Z");

  it("progresses intervals 1d -> 6d -> round(6 * EF) on Good/Easy recalls", () => {
    const first = computeNextSm2({ easeFactor: 2.5, intervalDays: 0, repetitions: 0 }, 4, baseTime);
    expect(first.repetitions).toBe(1);
    expect(first.intervalDays).toBe(1);
    expect(first.easeFactor).toBe(2.5);
    expect(first.dueAt.toISOString()).toBe("2027-01-02T00:00:00.000Z");

    const second = computeNextSm2(first, 4, first.dueAt);
    expect(second.repetitions).toBe(2);
    expect(second.intervalDays).toBe(6);

    const third = computeNextSm2(second, 5, second.dueAt);
    expect(third.repetitions).toBe(3);
    expect(third.intervalDays).toBe(15); // Math.round(6 * 2.5)
    expect(third.easeFactor).toBe(2.6);
  });

  it("resets repetitions and interval to 1 day on lapse (< 3)", () => {
    const lapsed = computeNextSm2(
      { easeFactor: 2.5, intervalDays: 20, repetitions: 4 },
      1,
      baseTime,
    );
    expect(lapsed.repetitions).toBe(0);
    expect(lapsed.intervalDays).toBe(1);
    expect(lapsed.easeFactor).toBeLessThan(2.5);
  });

  it("never drops easeFactor below 1.3", () => {
    const floored = computeNextSm2(
      { easeFactor: 1.31, intervalDays: 1, repetitions: 0 },
      0,
      baseTime,
    );
    expect(floored.easeFactor).toBe(1.3);
  });
});
