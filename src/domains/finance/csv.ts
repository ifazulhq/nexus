import { createHash } from "node:crypto";
import { normalizeCurrency, parseMoneyToScaled, scaledToDecimalString } from "@/lib/money";
import type { CsvColumnMapping } from "./schemas";

export const MAX_CSV_ROWS = 2000;

export interface ParsedCsv {
  headers: string[];
  rows: Record<string, string>[];
  truncated: boolean;
}

/**
 * Pure RFC 4180 CSV parser (handles BOM, CRLF/LF, quoted fields, escaped quotes).
 */
export function parseCsv(rawText: string, maxRows: number = MAX_CSV_ROWS): ParsedCsv {
  const text = rawText.replace(/^\uFEFF/, "");
  const records: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) {
        records.push(row);
      }
      row = [];
      field = "";
    } else if (ch === "\r") {
      // ignore; handled with \n or standalone
      if (text[i + 1] !== "\n") {
        row.push(field.trim());
        if (row.some((c) => c.length > 0)) {
          records.push(row);
        }
        row = [];
        field = "";
      }
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((c) => c.length > 0)) {
    records.push(row);
  }

  if (records.length === 0) {
    return { headers: [], rows: [], truncated: false };
  }

  const headers = (records[0] ?? []).map((h, idx) => h || `column_${idx + 1}`);
  const dataRecords = records.slice(1);
  const truncated = dataRecords.length > maxRows;
  const rows = dataRecords.slice(0, maxRows).map((cells) => {
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]!] = cells[c] ?? "";
    }
    return obj;
  });

  return { headers, rows, truncated };
}

export function suggestColumnMapping(headers: string[]): Partial<CsvColumnMapping> {
  const find = (patterns: RegExp[]) =>
    headers.find((h) => patterns.some((re) => re.test(h.trim().toLowerCase())));

  return {
    date: find([/^date$/, /occurred/, /txn.?date/, /transaction.?date/, /posted/]),
    amount: find([/^amount$/, /^amt$/, /^value$/, /total/]),
    type: find([/^type$/, /debit.*credit/, /direction/, /kind/]),
    currency: find([/^currency$/, /^curr$/, /iso/]),
    merchant: find([/merchant/, /payee/, /vendor/, /counterparty/, /name/]),
    description: find([/description/, /desc/, /memo/, /narration/, /note/]),
    category: find([/category/, /cat/]),
  };
}

/**
 * Neutralizes spreadsheet formula injection (CSV injection) before quoting RFC 4180 cells.
 */
export function escapeCsvCell(value: string | null | undefined): string {
  const raw = value ?? "";
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildTransactionDedupeHash(input: {
  workspaceId: string;
  ownerUserId: string;
  occurredDateIso: string; // YYYY-MM-DD
  type: "INCOME" | "EXPENSE" | "TRANSFER";
  amountDecimal: string; // exact 4dp e.g. "12.5000"
  currency: string;
  merchant: string | null;
  description: string | null;
}): string {
  const payload = [
    input.workspaceId,
    input.ownerUserId,
    input.occurredDateIso.slice(0, 10),
    input.type,
    input.amountDecimal,
    input.currency.toUpperCase(),
    (input.merchant ?? "").trim().toLowerCase(),
    (input.description ?? "").trim().toLowerCase(),
  ].join("|");
  return createHash("sha256").update(payload).digest("hex");
}

export interface NormalizedCsvRow {
  rowNumber: number;
  occurredAt: Date;
  occurredDate: string;
  type: "INCOME" | "EXPENSE" | "TRANSFER";
  amountScaled: bigint;
  amountDecimal: string;
  currency: string;
  merchant: string | null;
  description: string | null;
  categoryName: string | null;
  dedupeHash: string;
  error: string | null;
}

function parseFlexibleDate(raw: string): Date | null {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const dt = new Date(`${trimmed}T12:00:00.000Z`);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const dt = new Date(trimmed);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function normalizeTxnType(
  rawType: string,
  isNegativeAmount: boolean,
): "INCOME" | "EXPENSE" | "TRANSFER" {
  const norm = rawType.trim().toUpperCase();
  if (norm === "INCOME" || norm === "CREDIT" || norm === "CR" || norm === "DEPOSIT") {
    return "INCOME";
  }
  if (norm === "TRANSFER" || norm === "XFER") {
    return "TRANSFER";
  }
  if (norm === "EXPENSE" || norm === "DEBIT" || norm === "DR" || norm === "WITHDRAWAL") {
    return "EXPENSE";
  }
  return isNegativeAmount ? "EXPENSE" : "INCOME";
}

export function normalizeCsvRows(input: {
  rows: Record<string, string>[];
  mapping: CsvColumnMapping;
  defaultCurrency: string;
  workspaceId: string;
  ownerUserId: string;
}): NormalizedCsvRow[] {
  return input.rows.map((row, idx) => {
    const rowNumber = idx + 2; // 1-indexed including header
    const rawDate = row[input.mapping.date] ?? "";
    const parsedDate = parseFlexibleDate(rawDate);
    if (!parsedDate) {
      return {
        rowNumber,
        occurredAt: new Date(0),
        occurredDate: rawDate,
        type: "EXPENSE",
        amountScaled: 0n,
        amountDecimal: "0.0000",
        currency: input.defaultCurrency,
        merchant: null,
        description: null,
        categoryName: null,
        dedupeHash: "",
        error: `Invalid date "${rawDate}". Use YYYY-MM-DD or ISO date.`,
      };
    }

    const rawAmountClean = (row[input.mapping.amount] ?? "").replace(/,/g, "").trim();
    let signedScaled = 0n;
    try {
      signedScaled = parseMoneyToScaled(rawAmountClean);
    } catch {
      return {
        rowNumber,
        occurredAt: parsedDate,
        occurredDate: parsedDate.toISOString().slice(0, 10),
        type: "EXPENSE",
        amountScaled: 0n,
        amountDecimal: "0.0000",
        currency: input.defaultCurrency,
        merchant: null,
        description: null,
        categoryName: null,
        dedupeHash: "",
        error: `Invalid amount "${row[input.mapping.amount] ?? ""}".`,
      };
    }

    if (signedScaled === 0n) {
      return {
        rowNumber,
        occurredAt: parsedDate,
        occurredDate: parsedDate.toISOString().slice(0, 10),
        type: "EXPENSE",
        amountScaled: 0n,
        amountDecimal: "0.0000",
        currency: input.defaultCurrency,
        merchant: null,
        description: null,
        categoryName: null,
        dedupeHash: "",
        error: "Amount must be non-zero.",
      };
    }

    const isNeg = signedScaled < 0n;
    const absScaled = isNeg ? -signedScaled : signedScaled;
    const amountDecimal = scaledToDecimalString(absScaled);
    const rawType = input.mapping.type ? (row[input.mapping.type] ?? "") : "";
    const type = normalizeTxnType(rawType, isNeg);

    let currency = input.defaultCurrency;
    const rawCurrency = input.mapping.currency ? (row[input.mapping.currency] ?? "").trim() : "";
    if (rawCurrency) {
      try {
        currency = normalizeCurrency(rawCurrency);
      } catch {
        return {
          rowNumber,
          occurredAt: parsedDate,
          occurredDate: parsedDate.toISOString().slice(0, 10),
          type,
          amountScaled: absScaled,
          amountDecimal,
          currency: input.defaultCurrency,
          merchant: null,
          description: null,
          categoryName: null,
          dedupeHash: "",
          error: `Invalid currency "${rawCurrency}".`,
        };
      }
    }

    const merchant = input.mapping.merchant
      ? (row[input.mapping.merchant] ?? "").trim().slice(0, 120) || null
      : null;
    const description = input.mapping.description
      ? (row[input.mapping.description] ?? "").trim().slice(0, 500) || null
      : null;
    const categoryName = input.mapping.category
      ? (row[input.mapping.category] ?? "").trim().slice(0, 60) || null
      : null;
    const occurredDate = parsedDate.toISOString().slice(0, 10);

    return {
      rowNumber,
      occurredAt: parsedDate,
      occurredDate,
      type,
      amountScaled: absScaled,
      amountDecimal,
      currency,
      merchant,
      description,
      categoryName,
      dedupeHash: buildTransactionDedupeHash({
        workspaceId: input.workspaceId,
        ownerUserId: input.ownerUserId,
        occurredDateIso: occurredDate,
        type,
        amountDecimal,
        currency,
        merchant,
        description,
      }),
      error: null,
    };
  });
}
