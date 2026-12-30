import type { CalendarEventSource, CalendarEventStatus } from "@prisma/client";
import { computeNextOccurrence } from "@/lib/time/recurrence";

export interface CalendarEventRecord {
  id: string;
  workspaceId: string;
  title: string;
  description: string | null;
  location: string | null;
  category: string | null;
  color: string | null;
  startAt: Date;
  endAt: Date;
  timezone: string;
  isAllDay: boolean;
  recurrenceRule: string | null;
  source: CalendarEventSource;
  externalProviderId: string | null;
  status: CalendarEventStatus;
  taskId: string | null;
}

export interface ExpandedCalendarOccurrence {
  occurrenceKey: string;
  eventId: string;
  title: string;
  description: string | null;
  location: string | null;
  category: string | null;
  color: string | null;
  startAt: string;
  endAt: string;
  timezone: string;
  isAllDay: boolean;
  recurrenceRule: string | null;
  source: CalendarEventSource;
  status: CalendarEventStatus;
  taskId: string | null;
  isRecurringInstance: boolean;
  conflictIds: string[];
}

const MAX_OCCURRENCES_PER_EVENT = 366;

/**
 * Expands base calendar events (including DST-safe recurring events) within [rangeStart, rangeEnd).
 */
export function expandEventsInRange(
  events: CalendarEventRecord[],
  rangeStart: Date,
  rangeEnd: Date,
): ExpandedCalendarOccurrence[] {
  const occurrences: ExpandedCalendarOccurrence[] = [];

  for (const event of events) {
    const durationMs = Math.max(60_000, event.endAt.getTime() - event.startAt.getTime());

    if (!event.recurrenceRule) {
      if (event.endAt > rangeStart && event.startAt < rangeEnd) {
        occurrences.push({
          occurrenceKey: `${event.id}:${event.startAt.toISOString()}`,
          eventId: event.id,
          title: event.title,
          description: event.description,
          location: event.location,
          category: event.category,
          color: event.color,
          startAt: event.startAt.toISOString(),
          endAt: event.endAt.toISOString(),
          timezone: event.timezone,
          isAllDay: event.isAllDay,
          recurrenceRule: null,
          source: event.source,
          status: event.status,
          taskId: event.taskId,
          isRecurringInstance: false,
          conflictIds: [],
        });
      }
      continue;
    }

    let currentStart = new Date(event.startAt.getTime());
    let count = 0;

    while (currentStart < rangeEnd && count < MAX_OCCURRENCES_PER_EVENT) {
      const currentEnd = new Date(currentStart.getTime() + durationMs);
      if (currentEnd > rangeStart) {
        occurrences.push({
          occurrenceKey: `${event.id}:${currentStart.toISOString()}`,
          eventId: event.id,
          title: event.title,
          description: event.description,
          location: event.location,
          category: event.category,
          color: event.color,
          startAt: currentStart.toISOString(),
          endAt: currentEnd.toISOString(),
          timezone: event.timezone,
          isAllDay: event.isAllDay,
          recurrenceRule: event.recurrenceRule,
          source: event.source,
          status: event.status,
          taskId: event.taskId,
          isRecurringInstance: count > 0,
          conflictIds: [],
        });
      }

      const nextStart = computeNextOccurrence(currentStart, event.recurrenceRule, event.timezone);
      if (!nextStart || nextStart.getTime() <= currentStart.getTime()) {
        break;
      }
      currentStart = nextStart;
      count += 1;
    }
  }

  occurrences.sort((a, b) => a.startAt.localeCompare(b.startAt) || a.title.localeCompare(b.title));
  return attachConflictIds(occurrences);
}

/**
 * Detects overlapping intervals among timed, non-cancelled occurrences.
 * All-day and CANCELLED events do not trigger time-slot conflicts.
 */
export function attachConflictIds(
  occurrences: ExpandedCalendarOccurrence[],
): ExpandedCalendarOccurrence[] {
  const timed = occurrences
    .filter((o) => !o.isAllDay && o.status !== "CANCELLED")
    .map((o) => ({
      ref: o,
      startMs: Date.parse(o.startAt),
      endMs: Date.parse(o.endAt),
    }))
    .sort((a, b) => a.startMs - b.startMs);

  const conflictMap = new Map<string, Set<string>>();
  for (let i = 0; i < timed.length; i += 1) {
    const a = timed[i];
    if (!a) continue;
    for (let j = i + 1; j < timed.length; j += 1) {
      const b = timed[j];
      if (!b) continue;
      if (b.startMs >= a.endMs) {
        break;
      }
      // Half-open interval overlap: a.start < b.end && b.start < a.end
      if (a.startMs < b.endMs && b.startMs < a.endMs && a.ref.eventId !== b.ref.eventId) {
        const setA = conflictMap.get(a.ref.occurrenceKey) ?? new Set<string>();
        setA.add(b.ref.eventId);
        conflictMap.set(a.ref.occurrenceKey, setA);

        const setB = conflictMap.get(b.ref.occurrenceKey) ?? new Set<string>();
        setB.add(a.ref.eventId);
        conflictMap.set(b.ref.occurrenceKey, setB);
      }
    }
  }

  return occurrences.map((item) => ({
    ...item,
    conflictIds: [...(conflictMap.get(item.occurrenceKey) ?? [])],
  }));
}
