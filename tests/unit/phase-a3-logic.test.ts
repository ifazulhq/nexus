import { describe, expect, it } from "vitest";
import {
  computeNextOccurrence,
  getLocalDateTimeParts,
  localDateTimeToUtc,
  parseRecurrenceRule,
} from "@/lib/time/recurrence";
import { calculateGoalProgress } from "@/domains/goals/progress";
import { calculateHabitStats } from "@/domains/habits/streaks";

describe("DST-safe recurrence & timezone math", () => {
  it("preserves 09:00 local wall-clock time across US spring-forward DST (America/New_York)", () => {
    // 2026-03-07 09:00 EST (UTC-5) -> 14:00 UTC
    const beforeDst = localDateTimeToUtc(
      { year: 2026, month: 3, day: 7, hour: 9, minute: 0, second: 0 },
      "America/New_York",
    );
    expect(beforeDst.toISOString()).toBe("2026-03-07T14:00:00.000Z");

    // Next day is 2026-03-08 (DST starts at 02:00 -> 03:00 EDT, UTC-4), so 09:00 EDT = 13:00 UTC
    const afterDst = computeNextOccurrence(beforeDst, "DAILY", "America/New_York");
    expect(afterDst).not.toBeNull();
    expect(afterDst?.toISOString()).toBe("2026-03-08T13:00:00.000Z");
    const localAfter = getLocalDateTimeParts(afterDst!, "America/New_York");
    expect(localAfter.hour).toBe(9);
    expect(localAfter.minute).toBe(0);
  });

  it("preserves 09:00 local wall-clock time across US fall-back DST", () => {
    // 2026-10-31 09:00 EDT (UTC-4) -> 13:00 UTC
    const beforeFall = localDateTimeToUtc(
      { year: 2026, month: 10, day: 31, hour: 9, minute: 0, second: 0 },
      "America/New_York",
    );
    // 2026-11-01 is EST (UTC-5), so 09:00 EST = 14:00 UTC
    const afterFall = computeNextOccurrence(beforeFall, "DAILY", "America/New_York");
    expect(afterFall?.toISOString()).toBe("2026-11-01T14:00:00.000Z");
  });

  it("clamps monthly recurrence at month end (Jan 31 -> Feb 28)", () => {
    const jan31 = new Date("2026-01-31T10:00:00.000Z");
    const feb = computeNextOccurrence(jan31, "MONTHLY", "UTC");
    expect(feb?.toISOString()).toBe("2026-02-28T10:00:00.000Z");
  });

  it("parses WEEKLY;BYDAY rules and computes the next matching weekday", () => {
    expect(parseRecurrenceRule("FREQ=WEEKLY;BYDAY=MO,WE,FR")).toEqual({
      freq: "WEEKLY",
      interval: 1,
      byDay: [1, 3, 5],
    });
    // 2026-03-02 is Monday -> next match is Wednesday 2026-03-04
    const mon = new Date("2026-03-02T08:00:00.000Z");
    const next = computeNextOccurrence(mon, "FREQ=WEEKLY;BYDAY=MO,WE,FR", "UTC");
    expect(next?.toISOString()).toBe("2026-03-04T08:00:00.000Z");
  });
});

describe("Deterministic goal progress calculation", () => {
  it("calculates MANUAL, NUMERIC, MILESTONES (excluding SKIPPED), and TASKS (excluding CANCELLED/archived)", () => {
    expect(
      calculateGoalProgress({
        progressMode: "MANUAL",
        manualProgress: 140,
        targetValue: null,
        currentValue: null,
        milestones: [],
        tasks: [],
      }).percent,
    ).toBe(100);

    expect(
      calculateGoalProgress({
        progressMode: "NUMERIC",
        manualProgress: 0,
        targetValue: 20,
        currentValue: 5,
        unit: "books",
        milestones: [],
        tasks: [],
      }),
    ).toMatchObject({ percent: 25, summary: "5 / 20 books" });

    expect(
      calculateGoalProgress({
        progressMode: "MILESTONES",
        manualProgress: 0,
        targetValue: null,
        currentValue: null,
        milestones: [{ status: "COMPLETED" }, { status: "SKIPPED" }, { status: "PENDING" }],
        tasks: [],
      }),
    ).toMatchObject({ percent: 50, numerator: 1, denominator: 2 });

    expect(
      calculateGoalProgress({
        progressMode: "TASKS",
        manualProgress: 0,
        targetValue: null,
        currentValue: null,
        milestones: [],
        tasks: [
          { status: "DONE", archivedAt: null },
          { status: "TODO", archivedAt: null },
          { status: "CANCELLED", archivedAt: null },
          { status: "DONE", archivedAt: new Date() },
        ],
      }),
    ).toMatchObject({ percent: 50, numerator: 1, denominator: 2 });
  });
});

describe("Habit streaks & consistency rules", () => {
  it("preserves daily streak across SKIPPED rest days and unlogged today", () => {
    const stats = calculateHabitStats({
      todayLocalDate: "2026-03-10",
      startDate: "2026-03-07",
      endDate: null,
      frequencyType: "DAILY",
      frequencyConfig: {},
      entries: [
        { localDate: "2026-03-07", status: "COMPLETED" },
        { localDate: "2026-03-08", status: "SKIPPED" },
        { localDate: "2026-03-09", status: "COMPLETED" },
      ],
      windowDays: 4,
    });
    expect(stats.currentStreak).toBe(2);
    expect(stats.skippedInWindow).toBe(1);
    expect(stats.completedInWindow).toBe(2);
    expect(stats.scheduledInWindow).toBe(3);
  });

  it("computes WEEKLY_COUNT streaks accurately and uses non-shaming copy when zero", () => {
    const stats = calculateHabitStats({
      todayLocalDate: "2026-03-18",
      startDate: "2026-03-02",
      endDate: null,
      frequencyType: "WEEKLY_COUNT",
      frequencyConfig: { targetPerWeek: 2 },
      entries: [
        { localDate: "2026-03-02", status: "COMPLETED" },
        { localDate: "2026-03-04", status: "COMPLETED" },
        { localDate: "2026-03-10", status: "COMPLETED" },
        { localDate: "2026-03-12", status: "COMPLETED" },
      ],
      windowDays: 21,
    });
    expect(stats.currentStreak).toBe(2);
    expect(stats.unitLabel).toBe("week");

    const emptyStats = calculateHabitStats({
      todayLocalDate: "2026-03-10",
      startDate: "2026-03-08",
      endDate: null,
      frequencyType: "DAILY",
      frequencyConfig: {},
      entries: [],
    });
    expect(emptyStats.currentStreak).toBe(0);
    expect(emptyStats.supportiveMessage).toMatch(/fresh start/i);
  });
});
