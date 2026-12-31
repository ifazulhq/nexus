import { isValidIanaTimezone } from "@/domains/identity/schemas";

export interface ParsedCron {
  minutes: Set<number>;
  hours: Set<number>;
  daysOfMonth: Set<number>;
  months: Set<number>;
  daysOfWeek: Set<number>;
}

function expandField(field: string, min: number, max: number): Set<number> | null {
  const values = new Set<number>();
  const segments = field.split(",");
  for (const seg of segments) {
    const trimmed = seg.trim();
    if (!trimmed) return null;

    const [rangePart, stepPart] = trimmed.split("/");
    if (!rangePart) return null;
    if (trimmed.split("/").length > 2) return null;

    const step = stepPart ? Number(stepPart) : 1;
    if (!Number.isInteger(step) || step < 1 || step > max - min + 1) return null;

    let start = min;
    let end = max;
    if (rangePart === "*") {
      start = min;
      end = max;
    } else if (rangePart.includes("-")) {
      const bounds = rangePart.split("-");
      if (bounds.length !== 2) return null;
      start = Number(bounds[0]);
      end = Number(bounds[1]);
    } else {
      start = Number(rangePart);
      end = stepPart ? max : start;
    }

    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < min ||
      end > max ||
      start > end
    ) {
      return null;
    }

    for (let v = start; v <= end; v += step) {
      values.add(v);
    }
  }
  return values.size > 0 ? values : null;
}

/**
 * Parses a standard 5-field cron expression: `minute hour day-of-month month day-of-week`.
 * Pure deterministic parser with zero eval or dynamic code execution.
 */
export function parseCronExpression(expr: string): ParsedCron | null {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const minutes = expandField(parts[0]!, 0, 59);
  const hours = expandField(parts[1]!, 0, 23);
  const daysOfMonth = expandField(parts[2]!, 1, 31);
  const months = expandField(parts[3]!, 1, 12);
  const daysOfWeekRaw = expandField(parts[4]!, 0, 7);
  if (!minutes || !hours || !daysOfMonth || !months || !daysOfWeekRaw) return null;

  const daysOfWeek = new Set<number>();
  for (const d of daysOfWeekRaw) daysOfWeek.add(d === 7 ? 0 : d);

  return { minutes, hours, daysOfMonth, months, daysOfWeek };
}

export function isValidCronExpression(expr: string): boolean {
  return parseCronExpression(expr) !== null;
}

function getZonedParts(date: Date, timezone: string) {
  const safeTz = isValidIanaTimezone(timezone) ? timezone : "UTC";
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: safeTz,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    weekday: "short",
    hour12: false,
  });
  const map: Record<string, string> = {};
  for (const part of fmt.formatToParts(date)) {
    map[part.type] = part.value;
  }
  const dowMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const hourRaw = Number(map.hour ?? "0");
  return {
    minute: Number(map.minute ?? "0"),
    hour: hourRaw === 24 ? 0 : hourRaw,
    day: Number(map.day ?? "1"),
    month: Number(map.month ?? "1"),
    dayOfWeek: dowMap[map.weekday ?? "Sun"] ?? 0,
  };
}

/**
 * Computes the next scheduled UTC Date strictly after `fromDate` in the given IANA timezone.
 * Bounded search up to 366 days so invalid combinations never loop infinitely.
 */
export function computeNextCronRun(
  expr: string,
  fromDate: Date = new Date(),
  timezone = "UTC",
): Date | null {
  const parsed = parseCronExpression(expr);
  if (!parsed) return null;

  const cursor = new Date(fromDate.getTime());
  cursor.setUTCSeconds(0, 0);
  cursor.setUTCMinutes(cursor.getUTCMinutes() + 1);

  const maxIterations = 366 * 24 * 60;
  for (let i = 0; i < maxIterations; i += 1) {
    const p = getZonedParts(cursor, timezone);
    if (
      parsed.months.has(p.month) &&
      parsed.daysOfMonth.has(p.day) &&
      parsed.daysOfWeek.has(p.dayOfWeek) &&
      parsed.hours.has(p.hour) &&
      parsed.minutes.has(p.minute)
    ) {
      return cursor;
    }
    // Skip whole hour if hour doesn't match to stay fast
    if (!parsed.hours.has(p.hour)) {
      const rem = 60 - p.minute;
      cursor.setUTCMinutes(cursor.getUTCMinutes() + rem);
      i += rem - 1;
    } else {
      cursor.setUTCMinutes(cursor.getUTCMinutes() + 1);
    }
  }
  return null;
}

export const CRON_PRESETS: ReadonlyArray<{ label: string; expression: string }> = [
  { label: "Every 15 minutes", expression: "*/15 * * * *" },
  { label: "Hourly", expression: "0 * * * *" },
  { label: "Daily at 09:00", expression: "0 9 * * *" },
  { label: "Weekdays at 09:00", expression: "0 9 * * 1-5" },
  { label: "Weekly (Monday 09:00)", expression: "0 9 * * 1" },
];
