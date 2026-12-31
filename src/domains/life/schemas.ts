import { z } from "zod";
import { isValidIanaTimezone } from "@/domains/identity/schemas";
import { currencySchema, positiveMoneySchema } from "@/domains/finance/schemas";

const isoDate = z
  .string()
  .datetime({ offset: true })
  .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/));

export const obligationCategorySchema = z.enum([
  "INSURANCE",
  "VEHICLE",
  "ID_PASSPORT",
  "LICENCE",
  "WARRANTY",
  "TAX_LEGAL",
  "OTHER",
]);

export const obligationStatusSchema = z.enum(["UPCOMING", "IN_PROGRESS", "USER_MARKED_COMPLETE"]);

export const createTripSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    title: z.string().trim().min(1).max(120),
    destination: z.string().trim().min(1).max(120),
    timezone: z.string().trim().refine(isValidIanaTimezone, "Invalid timezone.").default("UTC"),
    startDate: isoDate,
    endDate: isoDate,
    budgetAmount: positiveMoneySchema.nullable().optional(),
    currency: currencySchema.default("USD"),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export const createItineraryItemSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    dayNumber: z.number().int().min(1).max(365).default(1),
    title: z.string().trim().min(1).max(160),
    location: z.string().trim().max(160).nullable().optional(),
    notes: z.string().trim().max(400).nullable().optional(),
  })
  .strict();

export const createPackingItemSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    label: z.string().trim().min(1).max(120),
  })
  .strict();

export const createHouseholdTaskSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    title: z.string().trim().min(1).max(160),
    assigneeName: z.string().trim().max(80).nullable().optional(),
    dueAt: isoDate.nullable().optional(),
  })
  .strict();

export const createGroceryItemSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    name: z.string().trim().min(1).max(120),
    quantity: z.string().trim().min(1).max(32).default("1"),
  })
  .strict();

export const createHouseholdBillSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    title: z.string().trim().min(1).max(120),
    amount: positiveMoneySchema,
    currency: currencySchema.default("USD"),
    dueAt: isoDate,
  })
  .strict();

export const createMaintenanceSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    assetName: z.string().trim().min(1).max(120),
    taskSummary: z.string().trim().min(1).max(200),
    nextDueAt: isoDate.nullable().optional(),
    notes: z.string().trim().max(400).nullable().optional(),
  })
  .strict();

export const createAdminRecordSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    kind: z.enum(["document_record", "obligation"]),
    title: z.string().trim().min(1).max(160),
    category: obligationCategorySchema.default("OTHER"),
    date: isoDate,
    referenceNo: z.string().trim().max(80).nullable().optional(),
    issuer: z.string().trim().max(120).nullable().optional(),
    documentId: z.string().trim().min(1).nullable().optional(),
    notes: z.string().trim().max(400).nullable().optional(),
  })
  .strict();
