import { describe, expect, it } from "vitest";
import {
  computeNextCronRun,
  isValidCronExpression,
  parseCronExpression,
} from "@/domains/workflows/cron";
import { evaluateWorkflowCondition } from "@/domains/workflows/engine";
import { sanitizeBullJobId } from "@/lib/queue/constants";
import { parseRedisConnection } from "@/lib/queue/redis";

describe("Phase C2 Workflows & Queue unit logic", () => {
  it("validates 5-field cron expressions and rejects malformed values", () => {
    expect(isValidCronExpression("0 9 * * *")).toBe(true);
    expect(isValidCronExpression("*/15 * * * 1-5")).toBe(true);
    expect(isValidCronExpression("0 0 1,15 * *")).toBe(true);
    expect(isValidCronExpression("99 * * * *")).toBe(false);
    expect(isValidCronExpression("0 9 * *")).toBe(false);
    expect(isValidCronExpression("every day")).toBe(false);
    expect(parseCronExpression("0 9 * * 7")?.daysOfWeek.has(0)).toBe(true);
  });

  it("computes next cron run strictly in the future with timezone support", () => {
    const base = new Date("2026-12-31T08:30:00.000Z");
    const nextUtc = computeNextCronRun("0 9 * * *", base, "UTC");
    expect(nextUtc?.toISOString()).toBe("2026-12-31T09:00:00.000Z");

    const nextQuarterly = computeNextCronRun("*/15 * * * *", base, "UTC");
    expect(nextQuarterly?.toISOString()).toBe("2026-12-31T08:45:00.000Z");
  });

  it("evaluates declarative workflow conditions safely without eval", () => {
    expect(
      evaluateWorkflowCondition(
        { operator: "always" },
        { openTaskCount: 0, overdueTaskCount: 0, utcDayOfWeek: 4 },
      ).passed,
    ).toBe(true);

    expect(
      evaluateWorkflowCondition(
        { operator: "has_overdue_tasks" },
        { openTaskCount: 2, overdueTaskCount: 0, utcDayOfWeek: 4 },
      ).passed,
    ).toBe(false);

    expect(
      evaluateWorkflowCondition(
        { operator: "open_tasks_gt", threshold: 2 },
        { openTaskCount: 3, overdueTaskCount: 0, utcDayOfWeek: 4 },
      ).passed,
    ).toBe(true);

    expect(
      evaluateWorkflowCondition(
        { operator: "day_of_week_in", days: [1, 2, 3] },
        { openTaskCount: 1, overdueTaskCount: 0, utcDayOfWeek: 4 },
      ).passed,
    ).toBe(false);
  });

  it("sanitizes BullMQ job IDs and parses Redis URLs safely", () => {
    expect(sanitizeBullJobId("wf:123:slot:2026-12-31T09:00")).toBe("wf_123_slot_2026-12-31T09_00");
    expect(parseRedisConnection("http://localhost:6379")).toBeNull();
    expect(parseRedisConnection("")).toBeNull();
    const parsed = parseRedisConnection("redis://user:pass@127.0.0.1:6380/2");
    expect(parsed).not.toBeNull();
    expect((parsed?.connection as { port: number }).port).toBe(6380);
    expect((parsed?.connection as { db: number }).db).toBe(2);
  });
});
