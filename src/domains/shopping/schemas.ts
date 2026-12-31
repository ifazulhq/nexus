import { z } from "zod";
import { currencySchema, optionalUrlSchema, positiveMoneySchema } from "@/domains/finance/schemas";

export const shoppingPrioritySchema = z.enum(["LOW", "MEDIUM", "HIGH"]);
export const returnReminderStatusSchema = z.enum(["OPEN", "COMPLETED", "DISMISSED"]);

const isoDate = z
  .string()
  .datetime({ offset: true })
  .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/));

export const createShoppingListSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    name: z.string().trim().min(1, "List name is required.").max(120),
    description: z.string().trim().max(400).nullable().optional(),
    isTemplate: z.boolean().default(false),
  })
  .strict();

export const createShoppingItemSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    name: z.string().trim().min(1, "Item name is required.").max(160),
    quantity: z.string().trim().min(1).max(32).default("1"),
    unit: z.string().trim().max(32).nullable().optional(),
    notes: z.string().trim().max(400).nullable().optional(),
    priority: shoppingPrioritySchema.default("MEDIUM"),
    estimatedPrice: positiveMoneySchema.nullable().optional(),
    currency: currencySchema.default("USD"),
  })
  .strict();

export const updateShoppingItemSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    completed: z.boolean().optional(),
    quantity: z.string().trim().min(1).max(32).optional(),
    notes: z.string().trim().max(400).nullable().optional(),
    priority: shoppingPrioritySchema.optional(),
  })
  .strict();

export const createWishlistItemSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    title: z.string().trim().min(1, "Product title is required.").max(160),
    merchant: z.string().trim().max(100).nullable().optional(),
    productUrl: optionalUrlSchema,
    notes: z.string().trim().max(400).nullable().optional(),
    targetPrice: positiveMoneySchema.nullable().optional(),
    currency: currencySchema.default("USD"),
    priority: shoppingPrioritySchema.default("MEDIUM"),
  })
  .strict();

export const createProductWatchSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    title: z.string().trim().min(1, "Product title is required.").max(160),
    merchant: z.string().trim().max(100).nullable().optional(),
    productUrl: optionalUrlSchema,
    targetPrice: positiveMoneySchema,
    currency: currencySchema.default("USD"),
  })
  .strict();

export const addPriceObservationSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    price: positiveMoneySchema,
    currency: currencySchema.default("USD"),
    merchant: z.string().trim().max(100).nullable().optional(),
    availability: z.string().trim().max(60).nullable().optional(),
  })
  .strict();

export const createWarrantySchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    productName: z.string().trim().min(1, "Product name is required.").max(160),
    merchant: z.string().trim().max(100).nullable().optional(),
    orderRef: z.string().trim().max(80).nullable().optional(),
    purchasedAt: isoDate,
    expiresAt: isoDate,
    documentId: z.string().trim().min(1).nullable().optional(),
    notes: z.string().trim().max(400).nullable().optional(),
  })
  .strict();

export const createReturnReminderSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    productName: z.string().trim().min(1, "Product name is required.").max(160),
    merchant: z.string().trim().max(100).nullable().optional(),
    orderRef: z.string().trim().max(80).nullable().optional(),
    returnByAt: isoDate,
    documentId: z.string().trim().min(1).nullable().optional(),
    notes: z.string().trim().max(400).nullable().optional(),
  })
  .strict();

export const updateReturnReminderSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    status: returnReminderStatusSchema,
  })
  .strict();
