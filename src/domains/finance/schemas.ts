import { z } from "zod";
import { parseMoneyToScaled } from "@/lib/money";

export const financialAccountTypeSchema = z.enum([
  "CHECKING",
  "SAVINGS",
  "CREDIT_CARD",
  "CASH",
  "INVESTMENT",
  "OTHER",
]);

export const financeCategoryTypeSchema = z.enum(["INCOME", "EXPENSE", "TRANSFER"]);
export const transactionTypeSchema = z.enum(["INCOME", "EXPENSE", "TRANSFER"]);
export const transactionSourceSchema = z.enum(["MANUAL", "CSV", "OCR", "INTEGRATION"]);
export const budgetPeriodSchema = z.enum(["WEEKLY", "MONTHLY", "YEARLY", "CUSTOM"]);
export const billingFrequencySchema = z.enum(["WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY"]);
export const subscriptionStatusSchema = z.enum([
  "ACTIVE",
  "PAUSED",
  "CANCELLATION_PENDING",
  "CANCELLED",
]);
export const savingsGoalStatusSchema = z.enum(["ACTIVE", "COMPLETED", "PAUSED", "ARCHIVED"]);

export const currencySchema = z
  .string()
  .trim()
  .transform((s) => s.toUpperCase())
  .refine((s) => /^[A-Z]{3}$/.test(s), "Use a 3-letter ISO 4217 currency code (e.g. USD, INR).");

export const positiveMoneySchema = z
  .string()
  .trim()
  .refine((v) => {
    try {
      return parseMoneyToScaled(v) > 0n;
    } catch {
      return false;
    }
  }, "Enter a positive decimal amount with up to 4 decimal places.");

export const signedMoneySchema = z
  .string()
  .trim()
  .refine((v) => {
    try {
      parseMoneyToScaled(v);
      return true;
    } catch {
      return false;
    }
  }, "Enter a valid decimal amount with up to 4 decimal places.");

export function sanitizeOptionalHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("//")) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export const optionalUrlSchema = z
  .string()
  .trim()
  .max(500)
  .nullable()
  .optional()
  .refine(
    (v) => !v || sanitizeOptionalHttpUrl(v) !== null,
    "Cancellation URL must use http:// or https://.",
  );

// Accounts
export const createAccountSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1, "Account name is required.").max(80),
  type: financialAccountTypeSchema.default("CHECKING"),
  currency: currencySchema.default("USD"),
  openingBalance: signedMoneySchema.default("0"),
});

export const updateAccountSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1).max(80).optional(),
  type: financialAccountTypeSchema.optional(),
  openingBalance: signedMoneySchema.optional(),
  isArchived: z.boolean().optional(),
});

// Categories
export const createCategorySchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1, "Category name is required.").max(60),
  type: financeCategoryTypeSchema,
  icon: z.string().trim().max(40).nullable().optional(),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit hex color.")
    .nullable()
    .optional(),
});

export const updateCategorySchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1).max(60).optional(),
  icon: z.string().trim().max(40).nullable().optional(),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit hex color.")
    .nullable()
    .optional(),
});

// Transactions
export const createTransactionSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  accountId: z.string().trim().min(1).nullable().optional(),
  categoryId: z.string().trim().min(1).nullable().optional(),
  type: transactionTypeSchema,
  amount: positiveMoneySchema,
  currency: currencySchema.default("USD"),
  merchant: z.string().trim().max(120).nullable().optional(),
  description: z.string().trim().max(500).nullable().optional(),
  occurredAt: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  source: transactionSourceSchema.default("MANUAL"),
});

export const updateTransactionSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  accountId: z.string().trim().min(1).nullable().optional(),
  categoryId: z.string().trim().min(1).nullable().optional(),
  type: transactionTypeSchema.optional(),
  amount: positiveMoneySchema.optional(),
  currency: currencySchema.optional(),
  merchant: z.string().trim().max(120).nullable().optional(),
  description: z.string().trim().max(500).nullable().optional(),
  occurredAt: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .optional(),
});

// Budgets
export const createBudgetSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    categoryId: z.string().trim().min(1).nullable().optional(),
    name: z.string().trim().min(1, "Budget name is required.").max(80),
    amount: positiveMoneySchema,
    currency: currencySchema.default("USD"),
    period: budgetPeriodSchema.default("MONTHLY"),
    startDate: z
      .string()
      .datetime({ offset: true })
      .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
    endDate: z
      .string()
      .datetime({ offset: true })
      .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
      .nullable()
      .optional(),
    alertThreshold: z.number().int().min(1).max(100).default(80),
  })
  .refine((data) => data.period !== "CUSTOM" || Boolean(data.endDate), {
    message: "Custom budgets require an end date.",
    path: ["endDate"],
  });

export const updateBudgetSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  categoryId: z.string().trim().min(1).nullable().optional(),
  name: z.string().trim().min(1).max(80).optional(),
  amount: positiveMoneySchema.optional(),
  currency: currencySchema.optional(),
  period: budgetPeriodSchema.optional(),
  startDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .optional(),
  endDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .nullable()
    .optional(),
  alertThreshold: z.number().int().min(1).max(100).optional(),
});

// Subscriptions
export const createSubscriptionSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  categoryId: z.string().trim().min(1).nullable().optional(),
  name: z.string().trim().min(1, "Subscription name is required.").max(100),
  amount: positiveMoneySchema,
  currency: currencySchema.default("USD"),
  billingFrequency: billingFrequencySchema.default("MONTHLY"),
  nextBillingAt: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  status: subscriptionStatusSchema.default("ACTIVE"),
  cancellationUrl: optionalUrlSchema,
  reminderDaysBefore: z.number().int().min(0).max(30).default(3),
  reminderEnabled: z.boolean().default(true),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const updateSubscriptionSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  categoryId: z.string().trim().min(1).nullable().optional(),
  name: z.string().trim().min(1).max(100).optional(),
  amount: positiveMoneySchema.optional(),
  currency: currencySchema.optional(),
  billingFrequency: billingFrequencySchema.optional(),
  nextBillingAt: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .optional(),
  status: subscriptionStatusSchema.optional(),
  cancellationUrl: optionalUrlSchema,
  reminderDaysBefore: z.number().int().min(0).max(30).optional(),
  reminderEnabled: z.boolean().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

// Savings goals & contributions
export const createSavingsGoalSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  title: z.string().trim().min(1, "Title is required.").max(100),
  targetAmount: positiveMoneySchema,
  currency: currencySchema.default("USD"),
  targetDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .nullable()
    .optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const updateSavingsGoalSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  title: z.string().trim().min(1).max(100).optional(),
  targetAmount: positiveMoneySchema.optional(),
  currency: currencySchema.optional(),
  targetDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .nullable()
    .optional(),
  status: savingsGoalStatusSchema.optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const createSavingsContributionSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  amount: positiveMoneySchema,
  occurredAt: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .optional(),
  note: z.string().trim().max(300).nullable().optional(),
});

// CSV import
export const csvMappingSchema = z.object({
  date: z.string().trim().min(1),
  amount: z.string().trim().min(1),
  type: z.string().trim().optional(),
  currency: z.string().trim().optional(),
  merchant: z.string().trim().optional(),
  description: z.string().trim().optional(),
  category: z.string().trim().optional(),
});

export const importCsvPreviewSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  fileName: z.string().trim().min(1).max(160).default("import.csv"),
  csvText: z.string().min(1, "CSV content is required.").max(2_000_000, "CSV file exceeds 2 MB."),
  defaultCurrency: currencySchema.default("USD"),
  accountId: z.string().trim().min(1).nullable().optional(),
  mapping: csvMappingSchema.optional(),
});

export const importCsvCommitSchema = importCsvPreviewSchema.extend({
  mapping: csvMappingSchema,
  skipDuplicates: z.boolean().default(true),
});

export type CsvColumnMapping = z.infer<typeof csvMappingSchema>;
