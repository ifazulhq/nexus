import { z } from "zod";

export const artifactCategorySchema = z.enum([
  "DOCUMENT_REPORT",
  "SPREADSHEET",
  "PRESENTATION",
  "PDF_DOCUMENT",
  "EMAIL_MESSAGE",
  "STUDY_MATERIAL",
  "MEETING_MINUTES",
  "TRAVEL_PLAN",
  "PERSONAL_REPORT",
]);

export const artifactStatusSchema = z.enum(["DRAFT", "REVIEWED", "ARCHIVED"]);

export const exportFormatSchema = z.enum([
  "MARKDOWN",
  "HTML",
  "CSV",
  "JSON_SLIDES",
  "PRINTABLE_PDF_HTML",
]);

export const createArtifactSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    title: z.string().trim().min(2, "Title is required.").max(180),
    category: artifactCategorySchema,
    brief: z.string().trim().max(2000).optional().default(""),
    content: z.string().max(50_000).optional(),
    useAiDraft: z.boolean().default(false),
    preferredProvider: z.enum(["gemini", "openai"]).optional(),
  })
  .strict();

export const updateArtifactSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    title: z.string().trim().min(2).max(180).optional(),
    content: z.string().min(1).max(50_000).optional(),
    status: artifactStatusSchema.optional(),
    reviewNote: z.string().trim().max(600).nullable().optional(),
    changeSummary: z.string().trim().max(200).optional(),
  })
  .strict();

export const exportArtifactSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    format: exportFormatSchema,
  })
  .strict();

export const insightActionSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    action: z.enum(["dismiss", "snooze", "act", "restore"]),
    snoozeHours: z.number().int().min(1).max(168).default(24),
  })
  .strict();

export const ARTIFACT_CATEGORY_LABELS: Record<z.infer<typeof artifactCategorySchema>, string> = {
  DOCUMENT_REPORT: "Document / Report",
  SPREADSHEET: "Spreadsheet",
  PRESENTATION: "Presentation / Slides",
  PDF_DOCUMENT: "PDF Report",
  EMAIL_MESSAGE: "Email / Message Draft",
  STUDY_MATERIAL: "Study Material",
  MEETING_MINUTES: "Meeting Agenda / Minutes",
  TRAVEL_PLAN: "Travel Plan",
  PERSONAL_REPORT: "Personal Report",
};

export type ArtifactCategoryValue = z.infer<typeof artifactCategorySchema>;
export type ExportFormatValue = z.infer<typeof exportFormatSchema>;
