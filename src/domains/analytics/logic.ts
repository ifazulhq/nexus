import { scaledToDisplayDecimal, toScaledMoney } from "@/lib/money";

export type AnalyticsWindowKey = "7d" | "30d" | "90d";

export function resolveAnalyticsWindow(
  raw: string | null | undefined,
  now: Date = new Date(),
): { key: AnalyticsWindowKey; days: number; startUtc: Date; endUtc: Date } {
  const key: AnalyticsWindowKey = raw === "7d" ? "7d" : raw === "90d" ? "90d" : "30d";
  const days = key === "7d" ? 7 : key === "90d" ? 90 : 30;
  const endUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const startUtc = new Date(endUtc.getTime() - days * 24 * 60 * 60 * 1000);
  return { key, days, startUtc, endUtc };
}

export function calculateCompletionRate(
  completed: number,
  totalEligible: number,
): {
  percent: number | null;
  denominatorLabel: string;
} {
  if (totalEligible <= 0) {
    return { percent: null, denominatorLabel: "0 eligible tasks in window" };
  }
  const pct = Math.round((completed / totalEligible) * 1000) / 10;
  return {
    percent: Math.min(100, Math.max(0, pct)),
    denominatorLabel: `${completed} completed of ${totalEligible} eligible tasks`,
  };
}

export interface UnusualExpenseFlag {
  transactionId: string;
  merchant: string;
  currency: string;
  amount: string;
  occurredDate: string;
  categoryMean: string;
  ratioToMean: number;
  caveat: string;
}

/**
 * Deterministic statistical outlier detector for logged expenses within a single currency.
 * Flags entries >= 2.0x the currency mean when sample size >= 3. Never provides financial advice.
 */
export function detectUnusualExpenses(
  expenses: ReadonlyArray<{
    id: string;
    merchant: string | null;
    currency: string;
    amount: { toString(): string } | string;
    occurredAt: Date;
  }>,
): UnusualExpenseFlag[] {
  const byCurrency = new Map<
    string,
    Array<{ id: string; merchant: string; currency: string; scaled: bigint; occurredAt: Date }>
  >();

  for (const e of expenses) {
    const scaled = toScaledMoney(e.amount);
    if (scaled <= 0n) continue;
    const list = byCurrency.get(e.currency) ?? [];
    list.push({
      id: e.id,
      merchant: e.merchant?.trim() || "Untitled expense",
      currency: e.currency,
      scaled,
      occurredAt: e.occurredAt,
    });
    byCurrency.set(e.currency, list);
  }

  const flags: UnusualExpenseFlag[] = [];

  for (const [currency, list] of byCurrency.entries()) {
    if (list.length < 3) continue;
    let sum = 0n;
    for (const item of list) sum += item.scaled;
    const meanScaled = sum / BigInt(list.length);
    if (meanScaled <= 0n) continue;

    for (const item of list) {
      // Compare exact integer ratio: item >= 2 * mean
      if (item.scaled >= meanScaled * 2n) {
        const tenths = Number((item.scaled * 10n) / meanScaled);
        flags.push({
          transactionId: item.id,
          merchant: item.merchant,
          currency,
          amount: scaledToDisplayDecimal(item.scaled),
          occurredDate: item.occurredAt.toISOString().slice(0, 10),
          categoryMean: scaledToDisplayDecimal(meanScaled),
          ratioToMean: tenths / 10,
          caveat:
            "Statistical outlier relative to your logged window average — may reflect normal one-off bills. Not financial advice.",
        });
      }
    }
  }

  return flags.sort((a, b) => b.ratioToMean - a.ratioToMean).slice(0, 5);
}

export function buildDailyDateBuckets(startUtc: Date, days: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < days; i++) {
    const dt = new Date(startUtc.getTime() + i * 24 * 60 * 60 * 1000);
    out.push(dt.toISOString().slice(0, 10));
  }
  return out;
}
