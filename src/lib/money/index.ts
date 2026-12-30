/**
 * Exact fixed-point monetary math using BigInt scaled by 10^4 (matching Prisma Decimal(18, 4)).
 * Zero floating-point arithmetic is used for additions, subtractions, sums, or comparisons.
 */

export const MONEY_SCALE = 10_000n;
export const MONEY_DECIMALS = 4;

const MONEY_STRING_RE = /^(-)?(\d+)(?:\.(\d{1,4}))?$/;

/**
 * Parses a strict decimal string (up to 4 fractional digits, no scientific notation) into a scaled BigInt.
 * Rejects NaN, Infinity, commas, extra decimals, or malformed strings.
 */
export function parseMoneyToScaled(input: string): bigint {
  const trimmed = input.trim();
  const match = MONEY_STRING_RE.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid monetary amount: "${input}"`);
  }
  const sign = match[1] === "-" ? -1n : 1n;
  const wholePart = BigInt(match[2] ?? "0");
  const fracRaw = match[3] ?? "";
  const fracPadded = fracRaw.padEnd(MONEY_DECIMALS, "0");
  const fracPart = BigInt(fracPadded);
  return sign * (wholePart * MONEY_SCALE + fracPart);
}

/**
 * Converts a Prisma Decimal (via `.toString()`), string, or bigint into a scaled BigInt.
 */
export function toScaledMoney(value: { toString(): string } | string | bigint): bigint {
  if (typeof value === "bigint") return value;
  const str = typeof value === "string" ? value : value.toString();
  // Prisma Decimal.toString() may emit more than 4 trailing zeros or exact 4 decimals; normalize strictly.
  const trimmed = str.trim();
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid decimal value: "${str}"`);
  }
  const sign = match[1] === "-" ? -1n : 1n;
  const wholePart = BigInt(match[2] ?? "0");
  const fracRaw = match[3] ?? "";
  if (fracRaw.length > MONEY_DECIMALS) {
    const trailing = fracRaw.slice(MONEY_DECIMALS);
    if (!/^0+$/.test(trailing)) {
      throw new Error(`Monetary value exceeds ${MONEY_DECIMALS} decimal places: "${str}"`);
    }
  }
  const fracPart = BigInt(fracRaw.slice(0, MONEY_DECIMALS).padEnd(MONEY_DECIMALS, "0"));
  return sign * (wholePart * MONEY_SCALE + fracPart);
}

/**
 * Converts a scaled BigInt to an exact decimal string suitable for Prisma Decimal writes (e.g. "123.4500").
 */
export function scaledToDecimalString(scaled: bigint, decimals: number = MONEY_DECIMALS): string {
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const whole = abs / MONEY_SCALE;
  const frac = (abs % MONEY_SCALE).toString().padStart(MONEY_DECIMALS, "0");
  const renderedFrac = decimals >= MONEY_DECIMALS ? frac : frac.slice(0, decimals);
  const body = decimals === 0 ? whole.toString() : `${whole.toString()}.${renderedFrac}`;
  return negative && abs !== 0n ? `-${body}` : body;
}

/**
 * Returns the compact decimal string trimmed to at least 2 decimals (e.g. "100.50", "12.3450" -> "12.345").
 */
export function scaledToDisplayDecimal(scaled: bigint): string {
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const whole = abs / MONEY_SCALE;
  const frac = (abs % MONEY_SCALE).toString().padStart(MONEY_DECIMALS, "0");
  const trimmedFrac = frac.replace(/0+$/, "").padEnd(2, "0");
  const body = `${whole.toString()}.${trimmedFrac}`;
  return negative && abs !== 0n ? `-${body}` : body;
}

export function addMoney(a: bigint, b: bigint): bigint {
  return a + b;
}

export function subMoney(a: bigint, b: bigint): bigint {
  return a - b;
}

export function sumMoney(values: ReadonlyArray<bigint>): bigint {
  let total = 0n;
  for (const v of values) total += v;
  return total;
}

/**
 * Exact integer-rounded percentage (0..∞) with 1 decimal place precision, e.g. 75.5.
 */
export function percentOfMoney(numerator: bigint, denominator: bigint): number {
  if (denominator <= 0n || numerator <= 0n) return 0;
  // Scale numerator by 1000 so integer division gives tenths of a percent
  const tenths = (numerator * 1000n + denominator / 2n) / denominator;
  return Number(tenths) / 10;
}

/**
 * Exact BigInt ratio multiply & divide rounded half-up to the nearest scaled unit.
 */
export function mulDivMoney(value: bigint, multiplier: bigint, divisor: bigint): bigint {
  if (divisor <= 0n) throw new Error("Divisor must be positive");
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const res = (abs * multiplier + divisor / 2n) / divisor;
  return negative && res !== 0n ? -res : res;
}

const ISO_CURRENCY_RE = /^[A-Z]{3}$/;

export function normalizeCurrency(code: string): string {
  const upper = code.trim().toUpperCase();
  if (!ISO_CURRENCY_RE.test(upper)) {
    throw new Error(`Invalid ISO 4217 currency code: "${code}"`);
  }
  return upper;
}

/**
 * Formats a scaled or decimal-string amount using Intl.NumberFormat for display only.
 * Never feed formatted output back into calculations.
 */
export function formatMoney(
  value: bigint | string,
  currency: string,
  locale: string = "en-US",
): string {
  const scaled = typeof value === "bigint" ? value : toScaledMoney(value);
  const abs = scaled < 0n ? -scaled : scaled;
  const whole = abs / MONEY_SCALE;
  const fracRaw = (abs % MONEY_SCALE).toString().padStart(MONEY_DECIMALS, "0");
  const hasSubCents = fracRaw.slice(2) !== "00";
  const displayFractionDigits = hasSubCents ? MONEY_DECIMALS : 2;
  const numericStr = `${scaled < 0n && abs !== 0n ? "-" : ""}${whole.toString()}.${fracRaw}`;

  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: normalizeCurrency(currency),
      minimumFractionDigits: displayFractionDigits,
      maximumFractionDigits: displayFractionDigits,
    }).format(numericStr as unknown as number);
  } catch {
    return `${currency.toUpperCase()} ${scaledToDisplayDecimal(scaled)}`;
  }
}

export const COMMON_CURRENCIES = [
  "USD",
  "INR",
  "EUR",
  "GBP",
  "CAD",
  "AUD",
  "JPY",
  "SGD",
  "AED",
] as const;
