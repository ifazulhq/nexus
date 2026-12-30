import { describe, expect, it } from "vitest";
import { expandEventsInRange } from "@/domains/calendar/logic";
import {
  buildReminderNotificationIdempotencyKey,
  isWithinQuietHours,
  sanitizeDeepLink,
} from "@/domains/notifications/logic";
import { getLocalDateTimeParts, localDateTimeToUtc } from "@/lib/time/recurrence";

describe("Calendar expansion & conflict detection", () => {
  it("expands recurring events across US DST spring-forward preserving local wall-clock time", () => {
    const startUtc = localDateTimeToUtc(
      { year: 2026, month: 3, day: 7, hour: 9, minute: 0, second: 0 },
      "America/New_York",
    );
    const endUtc = new Date(startUtc.getTime() + 60 * 60_000);

    const expanded = expandEventsInRange(
      [
        {
          id: "evt-1",
          workspaceId: "ws-1",
          title: "Daily standup",
          description: null,
          location: null,
          category: null,
          color: null,
          startAt: startUtc,
          endAt: endUtc,
          timezone: "America/New_York",
          isAllDay: false,
          recurrenceRule: "DAILY",
          source: "NEXUS",
          externalProviderId: null,
          status: "CONFIRMED",
          taskId: null,
        },
      ],
      new Date("2026-03-07T00:00:00.000Z"),
      new Date("2026-03-10T00:00:00.000Z"),
    );

    expect(expanded).toHaveLength(3);
    for (const occ of expanded) {
      const local = getLocalDateTimeParts(new Date(occ.startAt), "America/New_York");
      expect(local.hour).toBe(9);
      expect(local.minute).toBe(0);
    }
  });

  it("detects overlapping timed events and ignores touching, all-day, and cancelled events", () => {
    const expanded = expandEventsInRange(
      [
        {
          id: "a",
          workspaceId: "ws",
          title: "Meeting A",
          description: null,
          location: null,
          category: null,
          color: null,
          startAt: new Date("2026-03-10T10:00:00.000Z"),
          endAt: new Date("2026-03-10T11:00:00.000Z"),
          timezone: "UTC",
          isAllDay: false,
          recurrenceRule: null,
          source: "NEXUS",
          externalProviderId: null,
          status: "CONFIRMED",
          taskId: null,
        },
        {
          id: "b",
          workspaceId: "ws",
          title: "Meeting B (overlaps A)",
          description: null,
          location: null,
          category: null,
          color: null,
          startAt: new Date("2026-03-10T10:30:00.000Z"),
          endAt: new Date("2026-03-10T11:30:00.000Z"),
          timezone: "UTC",
          isAllDay: false,
          recurrenceRule: null,
          source: "NEXUS",
          externalProviderId: null,
          status: "CONFIRMED",
          taskId: null,
        },
        {
          id: "c",
          workspaceId: "ws",
          title: "Adjacent C (no overlap with A)",
          description: null,
          location: null,
          category: null,
          color: null,
          startAt: new Date("2026-03-10T11:00:00.000Z"),
          endAt: new Date("2026-03-10T12:00:00.000Z"),
          timezone: "UTC",
          isAllDay: false,
          recurrenceRule: null,
          source: "NEXUS",
          externalProviderId: null,
          status: "CONFIRMED",
          taskId: null,
        },
        {
          id: "d",
          workspaceId: "ws",
          title: "Cancelled D",
          description: null,
          location: null,
          category: null,
          color: null,
          startAt: new Date("2026-03-10T10:00:00.000Z"),
          endAt: new Date("2026-03-10T11:00:00.000Z"),
          timezone: "UTC",
          isAllDay: false,
          recurrenceRule: null,
          source: "NEXUS",
          externalProviderId: null,
          status: "CANCELLED",
          taskId: null,
        },
        {
          id: "e",
          workspaceId: "ws",
          title: "All-day Holiday",
          description: null,
          location: null,
          category: null,
          color: null,
          startAt: new Date("2026-03-10T00:00:00.000Z"),
          endAt: new Date("2026-03-11T00:00:00.000Z"),
          timezone: "UTC",
          isAllDay: true,
          recurrenceRule: null,
          source: "NEXUS",
          externalProviderId: null,
          status: "CONFIRMED",
          taskId: null,
        },
      ],
      new Date("2026-03-10T00:00:00.000Z"),
      new Date("2026-03-11T00:00:00.000Z"),
    );

    const byId = new Map(expanded.map((o) => [o.eventId, o]));
    expect(byId.get("a")?.conflictIds).toEqual(["b"]);
    expect(byId.get("b")?.conflictIds).toEqual(["a", "c"]);
    expect(byId.get("c")?.conflictIds).toEqual(["b"]);
    expect(byId.get("d")?.conflictIds).toEqual([]);
    expect(byId.get("e")?.conflictIds).toEqual([]);
  });
});

describe("Quiet hours & notification safety helpers", () => {
  it("handles overnight quiet hours (22:00 -> 07:00) in user timezone", () => {
    expect(
      isWithinQuietHours({
        now: new Date("2026-03-10T23:30:00.000Z"),
        timezone: "UTC",
        enabled: true,
        startHHMM: "22:00",
        endHHMM: "07:00",
      }),
    ).toBe(true);
    expect(
      isWithinQuietHours({
        now: new Date("2026-03-10T06:15:00.000Z"),
        timezone: "UTC",
        enabled: true,
        startHHMM: "22:00",
        endHHMM: "07:00",
      }),
    ).toBe(true);
    expect(
      isWithinQuietHours({
        now: new Date("2026-03-10T12:00:00.000Z"),
        timezone: "UTC",
        enabled: true,
        startHHMM: "22:00",
        endHHMM: "07:00",
      }),
    ).toBe(false);
  });

  it("handles same-day quiet hours window (13:00 -> 15:00)", () => {
    expect(
      isWithinQuietHours({
        now: new Date("2026-03-10T14:00:00.000Z"),
        timezone: "UTC",
        enabled: true,
        startHHMM: "13:00",
        endHHMM: "15:00",
      }),
    ).toBe(true);
    expect(
      isWithinQuietHours({
        now: new Date("2026-03-10T15:00:00.000Z"),
        timezone: "UTC",
        enabled: true,
        startHHMM: "13:00",
        endHHMM: "15:00",
      }),
    ).toBe(false);
  });

  it("sanitizes deep links to internal relative paths only", () => {
    expect(sanitizeDeepLink("/schedule")).toBe("/schedule");
    expect(sanitizeDeepLink("https://evil.example")).toBeNull();
    expect(sanitizeDeepLink("//evil.example")).toBeNull();
    expect(sanitizeDeepLink("javascript:alert(1)")).toBeNull();
    expect(buildReminderNotificationIdempotencyKey("r1", "2026-03-10T10:00:00.000Z")).toBe(
      "reminder:r1:2026-03-10T10:00:00.000Z",
    );
  });
});
