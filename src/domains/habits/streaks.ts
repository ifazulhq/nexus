import type { HabitEntryStatus, HabitFrequencyType } from "@prisma/client";
import { addDaysToLocalDate, getDayOfWeekFromLocalDate } from "@/lib/time/recurrence";

export interface HabitFrequencyConfig {
  daysOfWeek?: number[]; // 0=Sun..6=Sat for WEEKDAYS
  targetPerWeek?: number; // 1..7 for WEEKLY_COUNT
}

export interface HabitEntryPoint {
  localDate: string; // YYYY-MM-DD
  status: HabitEntryStatus;
}

export interface HabitStatsResult {
  currentStreak: number;
  longestStreak: number;
  completedInWindow: number;
  scheduledInWindow: number;
  skippedInWindow: number;
  consistencyPercent: number;
  unitLabel: "day" | "week";
  supportiveMessage: string;
}

function getIsoWeekKey(localDate: string): string {
  const [y = 1970, m = 1, d = 1] = localDate.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const dow = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() - dow + 1); // Monday start
  return `${String(utc.getUTCFullYear()).padStart(4, "0")}-${String(utc.getUTCMonth() + 1).padStart(2, "0")}-${String(utc.getUTCDate()).padStart(2, "0")}`;
}

export function isHabitScheduledOnDate(
  localDate: string,
  startDate: string,
  endDate: string | null,
  frequencyType: HabitFrequencyType,
  config: HabitFrequencyConfig,
): boolean {
  if (localDate < startDate) return false;
  if (endDate && localDate > endDate) return false;
  if (frequencyType === "DAILY") return true;
  if (frequencyType === "WEEKDAYS") {
    const days = config.daysOfWeek ?? [1, 2, 3, 4, 5];
    return days.includes(getDayOfWeekFromLocalDate(localDate));
  }
  return true;
}

/**
 * Deterministic habit streak and consistency calculator.
 * - Rest/skipped entries (`SKIPPED`) preserve an active streak and are excluded from the denominator.
 * - Today remains open (if not yet logged) so users never lose an active streak mid-day.
 * - Language stays calm and non-shaming.
 */
export function calculateHabitStats(input: {
  todayLocalDate: string;
  startDate: string;
  endDate: string | null;
  frequencyType: HabitFrequencyType;
  frequencyConfig: HabitFrequencyConfig;
  entries: HabitEntryPoint[];
  windowDays?: number;
}): HabitStatsResult {
  const windowDays = input.windowDays ?? 30;
  const entryMap = new Map<string, HabitEntryStatus>();
  for (const entry of input.entries) {
    entryMap.set(entry.localDate, entry.status);
  }

  const windowStart = addDaysToLocalDate(input.todayLocalDate, -(windowDays - 1));
  const effectiveStart = windowStart > input.startDate ? windowStart : input.startDate;

  if (input.frequencyType === "WEEKLY_COUNT") {
    const targetPerWeek = Math.max(1, Math.min(7, input.frequencyConfig.targetPerWeek ?? 3));
    const countsByWeek = new Map<string, number>();
    let completedInWindow = 0;
    let skippedInWindow = 0;

    for (const entry of input.entries) {
      if (entry.localDate < input.startDate || entry.localDate > input.todayLocalDate) continue;
      if (entry.status === "COMPLETED") {
        const weekKey = getIsoWeekKey(entry.localDate);
        countsByWeek.set(weekKey, (countsByWeek.get(weekKey) ?? 0) + 1);
        if (entry.localDate >= effectiveStart) completedInWindow += 1;
      } else if (entry.status === "SKIPPED" && entry.localDate >= effectiveStart) {
        skippedInWindow += 1;
      }
    }

    const firstWeek = getIsoWeekKey(input.startDate);
    const currentWeek = getIsoWeekKey(input.todayLocalDate);
    const weekKeys: string[] = [];
    for (let cursor = firstWeek; cursor <= currentWeek; cursor = addDaysToLocalDate(cursor, 7)) {
      weekKeys.push(cursor);
    }

    let longestStreak = 0;
    let running = 0;
    for (const weekKey of weekKeys) {
      if ((countsByWeek.get(weekKey) ?? 0) >= targetPerWeek) {
        running += 1;
        longestStreak = Math.max(longestStreak, running);
      } else {
        running = 0;
      }
    }

    let currentStreak = 0;
    for (let i = weekKeys.length - 1; i >= 0; i -= 1) {
      const weekKey = weekKeys[i];
      if (!weekKey) continue;
      const met = (countsByWeek.get(weekKey) ?? 0) >= targetPerWeek;
      if (met) {
        currentStreak += 1;
      } else if (weekKey === currentWeek) {
        // Current week is still in progress
        continue;
      } else {
        break;
      }
    }

    const weeksInWindow = Math.max(1, Math.round(windowDays / 7));
    const scheduledInWindow = weeksInWindow * targetPerWeek;
    const consistencyPercent = Math.min(
      100,
      Math.round((completedInWindow / scheduledInWindow) * 100),
    );

    return {
      currentStreak,
      longestStreak,
      completedInWindow,
      scheduledInWindow,
      skippedInWindow,
      consistencyPercent,
      unitLabel: "week",
      supportiveMessage:
        currentStreak > 0
          ? `${currentStreak}-week rhythm going strong.`
          : "Progress counts—log whenever you complete a session this week.",
    };
  }

  // DAILY or WEEKDAYS
  let completedInWindow = 0;
  let scheduledInWindow = 0;
  let skippedInWindow = 0;

  for (
    let cursor = effectiveStart;
    cursor <= input.todayLocalDate;
    cursor = addDaysToLocalDate(cursor, 1)
  ) {
    if (
      !isHabitScheduledOnDate(
        cursor,
        input.startDate,
        input.endDate,
        input.frequencyType,
        input.frequencyConfig,
      )
    ) {
      continue;
    }
    const status = entryMap.get(cursor);
    if (status === "SKIPPED") {
      skippedInWindow += 1;
      continue;
    }
    scheduledInWindow += 1;
    if (status === "COMPLETED") {
      completedInWindow += 1;
    }
  }

  const endScan =
    input.endDate && input.endDate < input.todayLocalDate ? input.endDate : input.todayLocalDate;

  let longestStreak = 0;
  let running = 0;
  for (let cursor = input.startDate; cursor <= endScan; cursor = addDaysToLocalDate(cursor, 1)) {
    if (
      !isHabitScheduledOnDate(
        cursor,
        input.startDate,
        input.endDate,
        input.frequencyType,
        input.frequencyConfig,
      )
    ) {
      continue;
    }
    const status = entryMap.get(cursor);
    if (status === "COMPLETED") {
      running += 1;
      longestStreak = Math.max(longestStreak, running);
    } else if (status === "SKIPPED") {
      // Rest days preserve the streak
      continue;
    } else if (cursor !== input.todayLocalDate) {
      running = 0;
    }
  }

  let currentStreak = 0;
  for (let cursor = endScan; cursor >= input.startDate; cursor = addDaysToLocalDate(cursor, -1)) {
    if (
      !isHabitScheduledOnDate(
        cursor,
        input.startDate,
        input.endDate,
        input.frequencyType,
        input.frequencyConfig,
      )
    ) {
      continue;
    }
    const status = entryMap.get(cursor);
    if (status === "COMPLETED") {
      currentStreak += 1;
    } else if (status === "SKIPPED") {
      continue;
    } else if (cursor === input.todayLocalDate) {
      continue;
    } else {
      break;
    }
  }

  const consistencyPercent =
    scheduledInWindow > 0 ? Math.round((completedInWindow / scheduledInWindow) * 100) : 0;

  return {
    currentStreak,
    longestStreak,
    completedInWindow,
    scheduledInWindow,
    skippedInWindow,
    consistencyPercent,
    unitLabel: "day",
    supportiveMessage:
      currentStreak > 0
        ? `${currentStreak} consecutive ${currentStreak === 1 ? "day" : "days"} — steady momentum.`
        : "Fresh start today — pick up whenever you're ready.",
  };
}
