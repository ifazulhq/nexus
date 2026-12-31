/**
 * Pure deterministic SM-2 spaced-repetition scheduler.
 * Quality ratings follow standard SuperMemo 2 (0..5):
 *   0-2: lapse (reset repetitions to 0, interval 1 day)
 *   3:   hard recall (small ease adjustment)
 *   4:   good recall
 *   5:   easy recall
 */

export interface Sm2State {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
}

export interface Sm2Result extends Sm2State {
  dueAt: Date;
}

const MIN_EASE_FACTOR = 1.3;
const MS_PER_DAY = 86_400_000;

export function computeNextSm2(
  current: Sm2State,
  quality: number,
  now: Date = new Date(),
): Sm2Result {
  const q = Math.max(0, Math.min(5, Math.round(quality)));
  let { easeFactor, intervalDays, repetitions } = current;

  if (q < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    if (repetitions === 0) {
      intervalDays = 1;
    } else if (repetitions === 1) {
      intervalDays = 6;
    } else {
      intervalDays = Math.max(1, Math.round(intervalDays * easeFactor));
    }
    repetitions += 1;
  }

  const nextEase = easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  easeFactor = Math.max(MIN_EASE_FACTOR, Number(nextEase.toFixed(2)));

  const dueAt = new Date(now.getTime() + intervalDays * MS_PER_DAY);
  return { easeFactor, intervalDays, repetitions, dueAt };
}
