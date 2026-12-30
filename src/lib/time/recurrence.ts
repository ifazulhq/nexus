/**
 * DST-safe, IANA-timezone-aware date & recurrence utilities.
 *
 * Supported recurrence rule subset (RFC 5545 style):
 * - "DAILY" or "FREQ=DAILY;INTERVAL=N"
 * - "WEEKLY" or "FREQ=WEEKLY;INTERVAL=N" or "FREQ=WEEKLY;BYDAY=MO,WE,FR"
 * - "MONTHLY" or "FREQ=MONTHLY;INTERVAL=N"
 * - "YEARLY" or "FREQ=YEARLY;INTERVAL=N"
 *
 * Local wall-clock time (hour/minute) is preserved across DST transitions.
 */

const DAY_CODE_TO_INDEX: Record<string, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
};

export interface LocalDateTimeParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
}

export interface ParsedRecurrenceRule {
  freq: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
  interval: number;
  byDay: number[]; // 0=Sun..6=Sat
}

export function getLocalDateTimeParts(date: Date, timezone: string): LocalDateTimeParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  const parts = formatter.formatToParts(date);
  const read = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const rawHour = read("hour");

  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: read("minute"),
    second: read("second"),
  };
}

/**
 * Returns local calendar date formatted as YYYY-MM-DD in the given IANA timezone.
 */
export function getLocalDateString(date: Date, timezone: string): string {
  const parts = getLocalDateTimeParts(date, timezone);
  return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

export function addDaysToLocalDate(localDate: string, deltaDays: number): string {
  const [y = 1970, m = 1, d = 1] = localDate.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${String(utc.getUTCFullYear()).padStart(4, "0")}-${String(utc.getUTCMonth() + 1).padStart(2, "0")}-${String(utc.getUTCDate()).padStart(2, "0")}`;
}

export function getDayOfWeekFromLocalDate(localDate: string): number {
  const [y = 1970, m = 1, d = 1] = localDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function getTimezoneOffsetMinutes(utcDate: Date, timezone: string): number {
  const parts = getLocalDateTimeParts(utcDate, timezone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return Math.round((asUtc - utcDate.getTime()) / 60_000);
}

/**
 * Converts a local wall-clock timestamp in an IANA timezone to the exact UTC Date.
 * Performs two-pass offset convergence to handle DST spring-forward and fall-back transitions.
 */
export function localDateTimeToUtc(parts: LocalDateTimeParts, timezone: string): Date {
  const naiveUtcMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  const firstGuessOffset = getTimezoneOffsetMinutes(new Date(naiveUtcMs), timezone);
  const passOne = naiveUtcMs - firstGuessOffset * 60_000;
  const secondGuessOffset = getTimezoneOffsetMinutes(new Date(passOne), timezone);
  return new Date(naiveUtcMs - secondGuessOffset * 60_000);
}

export function getLocalDayBoundsUtc(
  localDate: string,
  timezone: string,
): { startUtc: Date; endUtc: Date } {
  const [y = 1970, m = 1, d = 1] = localDate.split("-").map(Number);
  const startUtc = localDateTimeToUtc(
    { year: y, month: m, day: d, hour: 0, minute: 0, second: 0 },
    timezone,
  );
  const nextLocal = addDaysToLocalDate(localDate, 1);
  const [ny = 1970, nm = 1, nd = 2] = nextLocal.split("-").map(Number);
  const endUtc = localDateTimeToUtc(
    { year: ny, month: nm, day: nd, hour: 0, minute: 0, second: 0 },
    timezone,
  );
  return { startUtc, endUtc };
}

export function parseRecurrenceRule(rule: string): ParsedRecurrenceRule | null {
  const trimmed = rule.trim().toUpperCase();
  if (!trimmed) return null;

  if (
    trimmed === "DAILY" ||
    trimmed === "WEEKLY" ||
    trimmed === "MONTHLY" ||
    trimmed === "YEARLY"
  ) {
    return { freq: trimmed, interval: 1, byDay: [] };
  }

  let freq: ParsedRecurrenceRule["freq"] | null = null;
  let interval = 1;
  let byDay: number[] = [];

  for (const segment of trimmed.split(";")) {
    const [key, rawValue] = segment.split("=");
    if (!key || !rawValue) continue;
    if (
      key === "FREQ" &&
      (rawValue === "DAILY" ||
        rawValue === "WEEKLY" ||
        rawValue === "MONTHLY" ||
        rawValue === "YEARLY")
    ) {
      freq = rawValue;
    } else if (key === "INTERVAL") {
      const parsed = Number.parseInt(rawValue, 10);
      if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 365) {
        interval = parsed;
      }
    } else if (key === "BYDAY") {
      byDay = rawValue
        .split(",")
        .map((code) => DAY_CODE_TO_INDEX[code.trim()])
        .filter((v): v is number => v !== undefined);
    }
  }

  if (!freq) return null;
  return { freq, interval, byDay: [...new Set(byDay)].sort((a, b) => a - b) };
}

function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

/**
 * Computes the next UTC occurrence preserving local wall-clock time across DST changes.
 */
export function computeNextOccurrence(
  currentUtc: Date,
  recurrenceRule: string,
  timezone: string,
): Date | null {
  const parsed = parseRecurrenceRule(recurrenceRule);
  if (!parsed) return null;

  const local = getLocalDateTimeParts(currentUtc, timezone);
  let targetYear = local.year;
  let targetMonth = local.month;
  let targetDay = local.day;

  if (parsed.freq === "DAILY") {
    const nextStr = addDaysToLocalDate(getLocalDateString(currentUtc, timezone), parsed.interval);
    const [y = targetYear, m = targetMonth, d = targetDay] = nextStr.split("-").map(Number);
    targetYear = y;
    targetMonth = m;
    targetDay = d;
  } else if (parsed.freq === "WEEKLY") {
    const currentLocal = getLocalDateString(currentUtc, timezone);
    if (parsed.byDay.length === 0) {
      const nextStr = addDaysToLocalDate(currentLocal, 7 * parsed.interval);
      const [y = targetYear, m = targetMonth, d = targetDay] = nextStr.split("-").map(Number);
      targetYear = y;
      targetMonth = m;
      targetDay = d;
    } else {
      // Find next matching weekday strictly after today
      const currentDow = getDayOfWeekFromLocalDate(currentLocal);
      const laterInWeek = parsed.byDay.find((d) => d > currentDow);
      const deltaDays =
        laterInWeek !== undefined
          ? laterInWeek - currentDow
          : 7 * parsed.interval - currentDow + (parsed.byDay[0] ?? currentDow);
      const nextStr = addDaysToLocalDate(currentLocal, deltaDays);
      const [y = targetYear, m = targetMonth, d = targetDay] = nextStr.split("-").map(Number);
      targetYear = y;
      targetMonth = m;
      targetDay = d;
    }
  } else if (parsed.freq === "MONTHLY") {
    const zeroBasedMonth = local.month - 1 + parsed.interval;
    targetYear = local.year + Math.floor(zeroBasedMonth / 12);
    targetMonth = (zeroBasedMonth % 12) + 1;
    targetDay = Math.min(local.day, daysInMonth(targetYear, targetMonth));
  } else if (parsed.freq === "YEARLY") {
    targetYear = local.year + parsed.interval;
    targetDay = Math.min(local.day, daysInMonth(targetYear, targetMonth));
  }

  return localDateTimeToUtc(
    {
      year: targetYear,
      month: targetMonth,
      day: targetDay,
      hour: local.hour,
      minute: local.minute,
      second: local.second,
    },
    timezone,
  );
}
