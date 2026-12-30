import { z } from "zod";
import {
  currencySchema,
  positiveMoneySchema,
  transactionTypeSchema,
} from "@/domains/finance/schemas";

export const createReceiptProposalSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  type: transactionTypeSchema.default("EXPENSE"),
  amount: positiveMoneySchema.nullable().optional(),
  currency: currencySchema.default("USD"),
  merchant: z.string().trim().max(120).nullable().optional(),
  occurredAt: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .nullable()
    .optional(),
  description: z.string().trim().max(500).nullable().optional(),
  categoryId: z.string().trim().min(1).nullable().optional(),
});

export const confirmReceiptSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  accountId: z.string().trim().min(1).nullable().optional(),
  categoryId: z.string().trim().min(1).nullable().optional(),
  type: transactionTypeSchema.default("EXPENSE"),
  amount: positiveMoneySchema,
  currency: currencySchema.default("USD"),
  merchant: z.string().trim().max(120).nullable().optional(),
  occurredAt: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  description: z.string().trim().max(500).nullable().optional(),
});

export const updateDocumentSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  originalName: z.string().trim().min(1).max(160).optional(),
  folderId: z.string().trim().min(1).nullable().optional(),
  isReceipt: z.boolean().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
});
