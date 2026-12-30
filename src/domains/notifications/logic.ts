import { getLocalDateTimeParts } from "@/lib/time/recurrence";

function parseMinutesOfDay(hhmm: string): number {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/**
 * Evaluates whether `now` falls inside the user's quiet-hours window in their IANA timezone.
 * Supports both same-day windows (13:00–15:00) and overnight windows (22:00–07:00).
 */
export function isWithinQuietHours(input: {
  now: Date;
  timezone: string;
  enabled: boolean;
  startHHMM: string;
  endHHMM: string;
}): boolean {
  if (!input.enabled) return false;
  const parts = getLocalDateTimeParts(input.now, input.timezone);
  const currentMinutes = parts.hour * 60 + parts.minute;
  const startMinutes = parseMinutesOfDay(input.startHHMM);
  const endMinutes = parseMinutesOfDay(input.endHHMM);

  if (startMinutes === endMinutes) {
    return false;
  }
  if (startMinutes < endMinutes) {
    return currentMinutes >= startMinutes && currentMinutes < endMinutes;
  }
  // Overnight wrap (e.g., 22:00 -> 07:00)
  return currentMinutes >= startMinutes || currentMinutes < endMinutes;
}

/**
 * Ensures notification deep links stay on safe relative internal app routes.
 */
export function sanitizeDeepLink(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return null;
  }
  return trimmed;
}

export function buildReminderNotificationIdempotencyKey(
  reminderId: string,
  dueAtIso: string,
): string {
  return `reminder:${reminderId}:${dueAtIso}`;
}
