import { z } from "zod";
import { isValidIanaTimezone } from "@/domains/identity/schemas";

const isoDateTime = z
  .string()
  .datetime({ offset: true })
  .or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/))
  .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/));

export const mailProviderSchema = z.enum(["gmail", "microsoft_mail", "manual"]);

export const createDraftSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    provider: mailProviderSchema.default("manual"),
    externalThreadId: z.string().trim().max(160).nullable().optional(),
    externalMessageRef: z.string().trim().max(240).nullable().optional(),
    toAddress: z.string().trim().email("Enter a valid recipient email.").max(200),
    subject: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(8000),
    labels: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  })
  .strict();

export const updateDraftSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    toAddress: z.string().trim().email().max(200).optional(),
    subject: z.string().trim().min(1).max(200).optional(),
    body: z.string().trim().min(1).max(8000).optional(),
    labels: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  })
  .strict();

export const sendDraftApprovalSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    approvalHash: z.string().trim().length(64, "Invalid approval hash."),
    confirmed: z.literal(true, { message: "Explicit confirmation is required before sending." }),
  })
  .strict();

export const createFollowUpSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    draftId: z.string().trim().min(1).nullable().optional(),
    title: z.string().trim().min(1).max(160),
    contactLabel: z.string().trim().max(120).nullable().optional(),
    provider: mailProviderSchema.default("manual"),
    externalMessageRef: z.string().trim().max(240).nullable().optional(),
    dueAt: isoDateTime,
    timezone: z.string().trim().refine(isValidIanaTimezone, "Invalid timezone.").default("UTC"),
  })
  .strict();

export const toggleFollowUpSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    completed: z.boolean(),
  })
  .strict();

export const createContactSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    name: z.string().trim().min(1).max(120),
    email: z.string().trim().email("Enter a valid contact email.").max(200),
    label: z.string().trim().max(60).nullable().optional(),
    provider: mailProviderSchema.default("manual"),
    notes: z.string().trim().max(400).nullable().optional(),
  })
  .strict();

export const summarizeThreadSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    threadText: z.string().trim().min(5).max(8000),
    sourceRef: z.string().trim().max(240).nullable().optional(),
  })
  .strict();
