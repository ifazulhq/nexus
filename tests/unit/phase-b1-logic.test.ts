import { describe, expect, it } from "vitest";
import {
  addMoney,
  formatMoney,
  parseMoneyToScaled,
  percentOfMoney,
  scaledToDecimalString,
  scaledToDisplayDecimal,
  subMoney,
  sumMoney,
} from "@/lib/money";
import {
  escapeCsvCell,
  normalizeCsvRows,
  parseCsv,
  suggestColumnMapping,
} from "@/domains/finance/csv";
import {
  computeBudgetWindow,
  computeMonthlyEquivalentScaled,
  evaluateBudgetStatus,
} from "@/domains/finance/logic";
import { sanitizeOptionalHttpUrl } from "@/domains/finance/schemas";

describe("Phase B1 exact decimal money math", () => {
  it("avoids floating-point drift on 0.1 + 0.2 and exact sums", () => {
    const a = parseMoneyToScaled("0.1");
    const b = parseMoneyToScaled("0.2");
    expect(scaledToDisplayDecimal(addMoney(a, b))).toBe("0.30");
    expect(scaledToDecimalString(sumMoney([a, b, parseMoneyToScaled("99.70")]))).toBe("100.0000");
    expect(
      scaledToDisplayDecimal(subMoney(parseMoneyToScaled("10.0005"), parseMoneyToScaled("0.0005"))),
    ).toBe("10.00");
  });

  it("rejects malformed or over-precision amounts", () => {
    expect(() => parseMoneyToScaled("1e5")).toThrow();
    expect(() => parseMoneyToScaled("12.34567")).toThrow();
    expect(() => parseMoneyToScaled("abc")).toThrow();
    expect(() => parseMoneyToScaled("1,000.00")).toThrow();
  });

  it("computes exact ratios and formats ISO 4217 currencies", () => {
    expect(percentOfMoney(parseMoneyToScaled("80"), parseMoneyToScaled("100"))).toBe(80);
    expect(percentOfMoney(parseMoneyToScaled("1"), parseMoneyToScaled("3"))).toBe(33.3);
    expect(formatMoney("1234.5", "USD")).toBe("$1,234.50");
  });
});

describe("Phase B1 CSV parsing, dedupe hashing & formula injection defense", () => {
  it("parses RFC 4180 CSV with BOM, CRLF, quoted commas, and escaped quotes", () => {
    const csv =
      '\uFEFFDate,Amount,Merchant,Description\r\n2026-12-01,-42.50,"Coffee, ""Roasters""",Morning latte\r\n';
    const parsed = parseCsv(csv);
    expect(parsed.headers).toEqual(["Date", "Amount", "Merchant", "Description"]);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]?.Merchant).toBe('Coffee, "Roasters"');

    const mapping = suggestColumnMapping(parsed.headers);
    expect(mapping.date).toBe("Date");
    expect(mapping.amount).toBe("Amount");
    expect(mapping.merchant).toBe("Merchant");
    expect(mapping.description).toBe("Description");
  });

  it("neutralizes spreadsheet formula injection on CSV export", () => {
    expect(escapeCsvCell("=cmd|' /C calc'!A0")).toBe("'=cmd|' /C calc'!A0");
    expect(escapeCsvCell("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");
    expect(escapeCsvCell("-100")).toBe("'-100");
    expect(escapeCsvCell("@HYPERLINK")).toBe("'@HYPERLINK");
    expect(escapeCsvCell('Corner, "Cafe"')).toBe('"Corner, ""Cafe"""');
  });

  it("normalizes signed amounts, reports bad rows, and generates deterministic dedupe hashes", () => {
    const rows = normalizeCsvRows({
      rows: [
        { date: "2026-12-01", amount: "-15.25", merchant: "Bakery", description: "Bread" },
        { date: "2026-12-01", amount: "-15.25", merchant: "bakery", description: "bread" },
        { date: "bad-date", amount: "10", merchant: "Oops", description: "" },
        { date: "2026-12-02", amount: "0", merchant: "Zero", description: "" },
      ],
      mapping: {
        date: "date",
        amount: "amount",
        merchant: "merchant",
        description: "description",
      },
      defaultCurrency: "USD",
      workspaceId: "ws1",
      ownerUserId: "u1",
    });

    expect(rows[0]?.error).toBeNull();
    expect(rows[0]?.type).toBe("EXPENSE");
    expect(rows[0]?.amountDecimal).toBe("15.2500");
    expect(rows[0]?.dedupeHash).toBe(rows[1]?.dedupeHash);
    expect(rows[2]?.error).toMatch(/Invalid date/i);
    expect(rows[3]?.error).toMatch(/non-zero/i);
  });
});

describe("Phase B1 budgets, subscriptions & URL sanitization", () => {
  it("computes monthly budget windows and historical comparison statuses", () => {
    const ref = new Date("2026-12-15T12:00:00.000Z");
    const win = computeBudgetWindow("MONTHLY", ref, null, ref);
    expect(win.startUtc.toISOString().slice(0, 10)).toBe("2026-12-01");
    expect(win.endUtc.toISOString().slice(0, 10)).toBe("2027-01-01");
    expect(win.prevStartUtc.toISOString().slice(0, 10)).toBe("2026-11-01");

    expect(
      evaluateBudgetStatus({
        spentScaled: parseMoneyToScaled("400"),
        limitScaled: parseMoneyToScaled("500"),
        previousSpentScaled: parseMoneyToScaled("350"),
        alertThreshold: 80,
      }).status,
    ).toBe("WARNING");

    const exceeded = evaluateBudgetStatus({
      spentScaled: parseMoneyToScaled("550"),
      limitScaled: parseMoneyToScaled("500"),
      previousSpentScaled: parseMoneyToScaled("300"),
      alertThreshold: 80,
    });
    expect(exceeded.status).toBe("EXCEEDED");
    expect(scaledToDisplayDecimal(exceeded.remainingScaled)).toBe("-50.00");
    expect(scaledToDisplayDecimal(exceeded.deltaVsPreviousScaled)).toBe("250.00");
  });

  it("normalizes recurring billing frequencies to monthly equivalents using exact BigInt math", () => {
    expect(
      scaledToDisplayDecimal(computeMonthlyEquivalentScaled(parseMoneyToScaled("120"), "YEARLY")),
    ).toBe("10.00");
    expect(
      scaledToDisplayDecimal(computeMonthlyEquivalentScaled(parseMoneyToScaled("30"), "QUARTERLY")),
    ).toBe("10.00");
    expect(
      scaledToDisplayDecimal(computeMonthlyEquivalentScaled(parseMoneyToScaled("10"), "WEEKLY")),
    ).toBe("43.3333");
  });

  it("blocks unsafe cancellation URL schemes", () => {
    expect(sanitizeOptionalHttpUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeOptionalHttpUrl("data:text/html,hi")).toBeNull();
    expect(sanitizeOptionalHttpUrl("//evil.example/cancel")).toBeNull();
    expect(sanitizeOptionalHttpUrl("https://billing.example/manage")).toBe(
      "https://billing.example/manage",
    );
  });
});
