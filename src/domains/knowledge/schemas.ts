import { z } from "zod";
import { noteDocumentSchema } from "./content";

export const createFolderSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1, "Folder name is required.").max(80),
  parentFolderId: z.string().trim().min(1).nullable().optional(),
});

export const updateFolderSchema = z.object({
  name: z.string().trim().min(1, "Folder name is required.").max(80).optional(),
  parentFolderId: z.string().trim().min(1).nullable().optional(),
});

export const createNoteSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  folderId: z.string().trim().min(1).nullable().optional(),
  title: z.string().trim().min(1, "Note title is required.").max(200),
  content: noteDocumentSchema.optional(),
  isPinned: z.boolean().default(false),
  tags: z.array(z.string().trim().min(1).max(32)).max(15).optional(),
});

export const updateNoteSchema = z.object({
  folderId: z.string().trim().min(1).nullable().optional(),
  title: z.string().trim().min(1, "Note title is required.").max(200).optional(),
  content: noteDocumentSchema.optional(),
  isPinned: z.boolean().optional(),
  archived: z.boolean().optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(15).optional(),
  createVersion: z.boolean().optional(),
});

export type CreateFolderInput = z.infer<typeof createFolderSchema>;
export type UpdateFolderInput = z.infer<typeof updateFolderSchema>;
export type CreateNoteInput = z.infer<typeof createNoteSchema>;
export type UpdateNoteInput = z.infer<typeof updateNoteSchema>;
