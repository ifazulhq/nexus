import { mulDivMoney, percentOfMoney } from "@/lib/money";

export type BudgetPeriodType = "WEEKLY" | "MONTHLY" | "YEARLY" | "CUSTOM";
export type BillingFreq = "WEEKLY" | "MONTHLY" | "QUARTERLY" | "YEARLY";
export type BudgetHealthStatus = "ON_TRACK" | "WARNING" | "EXCEEDED";

export interface BudgetWindow {
  startUtc: Date;
  endUtc: Date;
  prevStartUtc: Date;
  prevEndUtc: Date;
}

/**
 * Computes active UTC period window [startUtc, endUtc) and preceding comparison window.
 */
export function computeBudgetWindow(
  period: BudgetPeriodType,
  startDate: Date,
  endDate: Date | null,
  referenceDate: Date = new Date(),
): BudgetWindow {
  const refY = referenceDate.getUTCFullYear();
  const refM = referenceDate.getUTCMonth();
  const refD = referenceDate.getUTCDate();

  switch (period) {
    case "MONTHLY": {
      const startUtc = new Date(Date.UTC(refY, refM, 1));
      const endUtc = new Date(Date.UTC(refY, refM + 1, 1));
      const prevStartUtc = new Date(Date.UTC(refY, refM - 1, 1));
      return { startUtc, endUtc, prevStartUtc, prevEndUtc: startUtc };
    }
    case "YEARLY": {
      const startUtc = new Date(Date.UTC(refY, 0, 1));
      const endUtc = new Date(Date.UTC(refY + 1, 0, 1));
      const prevStartUtc = new Date(Date.UTC(refY - 1, 0, 1));
      return { startUtc, endUtc, prevStartUtc, prevEndUtc: startUtc };
    }
    case "WEEKLY": {
      // ISO week (Monday 00:00 UTC to next Monday 00:00 UTC)
      const dayOfWeek = referenceDate.getUTCDay(); // 0=Sun..6=Sat
      const offsetToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const startUtc = new Date(Date.UTC(refY, refM, refD + offsetToMonday));
      const endUtc = new Date(startUtc.getTime() + 7 * 24 * 60 * 60 * 1000);
      const prevStartUtc = new Date(startUtc.getTime() - 7 * 24 * 60 * 60 * 1000);
      return { startUtc, endUtc, prevStartUtc, prevEndUtc: startUtc };
    }
    case "CUSTOM": {
      const startUtc = new Date(
        Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), startDate.getUTCDate()),
      );
      const rawEnd = endDate ?? new Date(startUtc.getTime() + 30 * 24 * 60 * 60 * 1000);
      const endUtc = new Date(
        Date.UTC(rawEnd.getUTCFullYear(), rawEnd.getUTCMonth(), rawEnd.getUTCDate() + 1),
      );
      const durationMs = Math.max(24 * 60 * 60 * 1000, endUtc.getTime() - startUtc.getTime());
      const prevStartUtc = new Date(startUtc.getTime() - durationMs);
      return { startUtc, endUtc, prevStartUtc, prevEndUtc: startUtc };
    }
  }
}

export function evaluateBudgetStatus(input: {
  spentScaled: bigint;
  limitScaled: bigint;
  previousSpentScaled: bigint;
  alertThreshold: number;
}): {
  percentUsed: number;
  remainingScaled: bigint;
  deltaVsPreviousScaled: bigint;
  status: BudgetHealthStatus;
} {
  const percentUsed = percentOfMoney(input.spentScaled, input.limitScaled);
  const remainingScaled = input.limitScaled - input.spentScaled;
  const deltaVsPreviousScaled = input.spentScaled - input.previousSpentScaled;

  let status: BudgetHealthStatus = "ON_TRACK";
  if (input.spentScaled > input.limitScaled) {
    status = "EXCEEDED";
  } else if (percentUsed >= input.alertThreshold) {
    status = "WARNING";
  }

  return { percentUsed, remainingScaled, deltaVsPreviousScaled, status };
}

/**
 * Exact BigInt monthly equivalent for recurring subscription normalization.
 */
export function computeMonthlyEquivalentScaled(amountScaled: bigint, freq: BillingFreq): bigint {
  switch (freq) {
    case "WEEKLY":
      return mulDivMoney(amountScaled, 52n, 12n);
    case "MONTHLY":
      return amountScaled;
    case "QUARTERLY":
      return mulDivMoney(amountScaled, 1n, 3n);
    case "YEARLY":
      return mulDivMoney(amountScaled, 1n, 12n);
  }
}

export function daysUntilUtc(target: Date, now: Date = new Date()): number {
  const targetDay = Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate());
  const nowDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((targetDay - nowDay) / (24 * 60 * 60 * 1000));
}
