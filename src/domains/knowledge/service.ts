import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordActivityEvent, recordAuditEvent } from "@/lib/audit";
import {
  buildNoteSnippet,
  createDefaultNoteDocument,
  extractPlainText,
  noteDocumentSchema,
  sanitizeNoteDocument,
  type NoteDocument,
} from "./content";
import type {
  CreateFolderInput,
  CreateNoteInput,
  UpdateFolderInput,
  UpdateNoteInput,
} from "./schemas";

const noteInclude = {
  folder: { select: { id: true, name: true } },
  tags: {
    include: {
      tag: { select: { id: true, name: true, color: true } },
    },
  },
  _count: { select: { versions: true } },
} satisfies Prisma.NoteInclude;

function normalizeTags(raw: string[] | undefined): string[] {
  if (!raw) return [];
  const unique = new Set<string>();
  for (const tag of raw) {
    const clean = tag.trim().toLowerCase();
    if (clean) unique.add(clean);
  }
  return [...unique];
}

function parseStoredContent(raw: Prisma.JsonValue): NoteDocument {
  const parsed = noteDocumentSchema.safeParse(raw);
  return parsed.success ? parsed.data : createDefaultNoteDocument();
}

function formatNote(note: Prisma.NoteGetPayload<{ include: typeof noteInclude }>, query?: string) {
  const content = parseStoredContent(note.content);
  return {
    id: note.id,
    workspaceId: note.workspaceId,
    ownerUserId: note.ownerUserId,
    folderId: note.folderId,
    folder: note.folder,
    title: note.title,
    content,
    snippet: buildNoteSnippet(note.plainTextIndex, query),
    isPinned: note.isPinned,
    archivedAt: note.archivedAt ? note.archivedAt.toISOString() : null,
    versionCount: note._count.versions,
    tags: note.tags.map((t) => t.tag),
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
  };
}

// =============================================================================
// Folders
// =============================================================================

export async function listFolders(workspaceId: string) {
  const folders = await db.folder.findMany({
    where: { workspaceId },
    include: {
      _count: { select: { notes: { where: { archivedAt: null } } } },
    },
    orderBy: [{ name: "asc" }],
  });

  return folders.map((f) => ({
    id: f.id,
    workspaceId: f.workspaceId,
    parentFolderId: f.parentFolderId,
    name: f.name,
    noteCount: f._count.notes,
    createdAt: f.createdAt.toISOString(),
    updatedAt: f.updatedAt.toISOString(),
  }));
}

async function assertFolderInWorkspace(workspaceId: string, folderId: string | null | undefined) {
  if (!folderId) return;
  const folder = await db.folder.findFirst({
    where: { id: folderId, workspaceId },
    select: { id: true },
  });
  if (!folder) {
    throw new AppError("NOT_FOUND", "Folder not found in this workspace.", 404);
  }
}

async function wouldCreateFolderCycle(
  workspaceId: string,
  folderId: string,
  nextParentId: string,
): Promise<boolean> {
  if (folderId === nextParentId) return true;
  let cursor: string | null = nextParentId;
  for (let depth = 0; depth < 32 && cursor; depth += 1) {
    const row: { parentFolderId: string | null } | null = await db.folder.findFirst({
      where: { id: cursor, workspaceId },
      select: { parentFolderId: true },
    });
    if (!row) return false;
    if (row.parentFolderId === folderId) return true;
    cursor = row.parentFolderId;
  }
  return false;
}

export async function createFolder(workspaceId: string, userId: string, input: CreateFolderInput) {
  await assertFolderInWorkspace(workspaceId, input.parentFolderId);

  const dup = await db.folder.findFirst({
    where: {
      workspaceId,
      parentFolderId: input.parentFolderId ?? null,
      name: { equals: input.name, mode: "insensitive" },
    },
    select: { id: true },
  });
  if (dup) {
    throw new AppError("CONFLICT", "A folder with this name already exists here.", 409);
  }

  const folder = await db.folder.create({
    data: {
      workspaceId,
      parentFolderId: input.parentFolderId ?? null,
      name: input.name,
      ownerUserId: userId,
    },
  });

  return {
    id: folder.id,
    workspaceId: folder.workspaceId,
    parentFolderId: folder.parentFolderId,
    name: folder.name,
    noteCount: 0,
    createdAt: folder.createdAt.toISOString(),
    updatedAt: folder.updatedAt.toISOString(),
  };
}

export async function updateFolder(
  workspaceId: string,
  folderId: string,
  input: UpdateFolderInput,
) {
  const existing = await db.folder.findFirst({
    where: { id: folderId, workspaceId },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Folder not found.", 404);
  }

  if (input.parentFolderId !== undefined && input.parentFolderId !== null) {
    await assertFolderInWorkspace(workspaceId, input.parentFolderId);
    if (await wouldCreateFolderCycle(workspaceId, folderId, input.parentFolderId)) {
      throw new AppError("VALIDATION_ERROR", "Cannot move a folder inside itself.", 400);
    }
  }

  const updated = await db.folder.update({
    where: { id: existing.id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.parentFolderId !== undefined ? { parentFolderId: input.parentFolderId } : {}),
    },
    include: {
      _count: { select: { notes: { where: { archivedAt: null } } } },
    },
  });

  return {
    id: updated.id,
    workspaceId: updated.workspaceId,
    parentFolderId: updated.parentFolderId,
    name: updated.name,
    noteCount: updated._count.notes,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function deleteFolder(workspaceId: string, folderId: string) {
  const existing = await db.folder.findFirst({
    where: { id: folderId, workspaceId },
    select: { id: true, parentFolderId: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Folder not found.", 404);
  }

  // Safely reparent child folders and notes instead of deleting user notes
  await db.$transaction(async (tx) => {
    await tx.folder.updateMany({
      where: { workspaceId, parentFolderId: existing.id },
      data: { parentFolderId: existing.parentFolderId },
    });
    await tx.note.updateMany({
      where: { workspaceId, folderId: existing.id },
      data: { folderId: existing.parentFolderId },
    });
    await tx.folder.delete({ where: { id: existing.id } });
  });

  return { deleted: true, id: existing.id };
}

// =============================================================================
// Notes & Version History
// =============================================================================

export async function listNotes(input: {
  workspaceId: string;
  folderId?: string | null;
  tag?: string;
  q?: string;
  pinnedOnly?: boolean;
  archived?: boolean;
  limit?: number;
}) {
  const limit = Math.max(1, Math.min(100, input.limit ?? 60));
  const where: Prisma.NoteWhereInput = {
    workspaceId: input.workspaceId,
    archivedAt: input.archived ? { not: null } : null,
  };

  if (input.folderId !== undefined) {
    where.folderId = input.folderId;
  }
  if (input.pinnedOnly) {
    where.isPinned = true;
  }
  if (input.tag) {
    where.tags = {
      some: { tag: { name: input.tag.trim().toLowerCase() } },
    };
  }
  if (input.q && input.q.trim().length > 0) {
    const query = input.q.trim();
    where.OR = [
      { title: { contains: query, mode: "insensitive" } },
      { plainTextIndex: { contains: query, mode: "insensitive" } },
    ];
  }

  const notes = await db.note.findMany({
    where,
    include: noteInclude,
    orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }],
    take: limit,
  });

  return notes.map((note) => formatNote(note, input.q));
}

export async function getNoteById(workspaceId: string, noteId: string) {
  const note = await db.note.findFirst({
    where: { id: noteId, workspaceId },
    include: noteInclude,
  });
  if (!note) {
    throw new AppError("NOT_FOUND", "Note not found.", 404);
  }
  return formatNote(note);
}

export async function createNote(workspaceId: string, userId: string, input: CreateNoteInput) {
  await assertFolderInWorkspace(workspaceId, input.folderId);
  const safeDoc = sanitizeNoteDocument(input.content ?? createDefaultNoteDocument());
  const plainTextIndex = extractPlainText(safeDoc);
  const tagNames = normalizeTags(input.tags);

  const created = await db.$transaction(async (tx) => {
    const note = await tx.note.create({
      data: {
        workspaceId,
        ownerUserId: userId,
        folderId: input.folderId ?? null,
        title: input.title,
        content: safeDoc as unknown as Prisma.InputJsonValue,
        plainTextIndex,
        isPinned: input.isPinned,
      },
    });

    await tx.noteVersion.create({
      data: {
        noteId: note.id,
        versionNumber: 1,
        title: note.title,
        content: safeDoc as unknown as Prisma.InputJsonValue,
        plainTextIndex,
        createdByUserId: userId,
      },
    });

    for (const name of tagNames) {
      const tag = await tx.tag.upsert({
        where: { workspaceId_name: { workspaceId, name } },
        update: {},
        create: { workspaceId, name },
      });
      await tx.noteTag.create({ data: { noteId: note.id, tagId: tag.id } });
    }

    return tx.note.findUniqueOrThrow({ where: { id: note.id }, include: noteInclude });
  });

  await recordActivityEvent({
    workspaceId,
    actorUserId: userId,
    action: "note.created",
    entityType: "note",
    entityId: created.id,
  });

  return formatNote(created);
}

export async function updateNote(
  workspaceId: string,
  userId: string,
  noteId: string,
  input: UpdateNoteInput,
) {
  const existing = await db.note.findFirst({
    where: { id: noteId, workspaceId },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Note not found.", 404);
  }
  if (input.folderId !== undefined) {
    await assertFolderInWorkspace(workspaceId, input.folderId);
  }

  const nextTitle = input.title ?? existing.title;
  const safeDoc =
    input.content !== undefined
      ? sanitizeNoteDocument(input.content)
      : parseStoredContent(existing.content);
  const nextPlainText =
    input.content !== undefined ? extractPlainText(safeDoc) : existing.plainTextIndex;
  const contentChanged =
    input.content !== undefined &&
    JSON.stringify(safeDoc) !== JSON.stringify(parseStoredContent(existing.content));
  const titleChanged = input.title !== undefined && input.title !== existing.title;
  const tagNames = input.tags !== undefined ? normalizeTags(input.tags) : undefined;

  const updated = await db.$transaction(async (tx) => {
    await tx.note.update({
      where: { id: existing.id },
      data: {
        ...(input.folderId !== undefined ? { folderId: input.folderId } : {}),
        ...(input.title !== undefined ? { title: nextTitle } : {}),
        ...(input.content !== undefined
          ? {
              content: safeDoc as unknown as Prisma.InputJsonValue,
              plainTextIndex: nextPlainText,
            }
          : {}),
        ...(input.isPinned !== undefined ? { isPinned: input.isPinned } : {}),
        ...(input.archived !== undefined ? { archivedAt: input.archived ? new Date() : null } : {}),
      },
    });

    if (tagNames !== undefined) {
      await tx.noteTag.deleteMany({ where: { noteId: existing.id } });
      for (const name of tagNames) {
        const tag = await tx.tag.upsert({
          where: { workspaceId_name: { workspaceId, name } },
          update: {},
          create: { workspaceId, name },
        });
        await tx.noteTag.create({ data: { noteId: existing.id, tagId: tag.id } });
      }
    }

    if (input.createVersion || contentChanged || titleChanged) {
      const latest = await tx.noteVersion.findFirst({
        where: { noteId: existing.id },
        orderBy: { versionNumber: "desc" },
        select: { versionNumber: true, createdAt: true },
      });

      const ageMs = latest ? Date.now() - latest.createdAt.getTime() : Infinity;
      if (input.createVersion || ageMs >= 60_000 || !latest) {
        await tx.noteVersion.create({
          data: {
            noteId: existing.id,
            versionNumber: (latest?.versionNumber ?? 0) + 1,
            title: nextTitle,
            content: safeDoc as unknown as Prisma.InputJsonValue,
            plainTextIndex: nextPlainText,
            createdByUserId: userId,
          },
        });
      }
    }

    return tx.note.findUniqueOrThrow({ where: { id: existing.id }, include: noteInclude });
  });

  return formatNote(updated);
}

export async function listNoteVersions(workspaceId: string, noteId: string) {
  const note = await db.note.findFirst({
    where: { id: noteId, workspaceId },
    select: { id: true },
  });
  if (!note) {
    throw new AppError("NOT_FOUND", "Note not found.", 404);
  }

  const versions = await db.noteVersion.findMany({
    where: { noteId: note.id },
    orderBy: { versionNumber: "desc" },
    take: 50,
  });

  return versions.map((v) => ({
    id: v.id,
    versionNumber: v.versionNumber,
    title: v.title,
    content: parseStoredContent(v.content),
    snippet: buildNoteSnippet(v.plainTextIndex),
    createdAt: v.createdAt.toISOString(),
  }));
}

export async function restoreNoteVersion(
  workspaceId: string,
  userId: string,
  noteId: string,
  versionId: string,
) {
  const note = await db.note.findFirst({
    where: { id: noteId, workspaceId },
    select: { id: true },
  });
  if (!note) {
    throw new AppError("NOT_FOUND", "Note not found.", 404);
  }

  const target = await db.noteVersion.findFirst({
    where: { id: versionId, noteId: note.id },
  });
  if (!target) {
    throw new AppError("NOT_FOUND", "Note version not found.", 404);
  }

  const safeDoc = sanitizeNoteDocument(parseStoredContent(target.content));
  return updateNote(workspaceId, userId, note.id, {
    title: target.title,
    content: safeDoc,
    createVersion: true,
  });
}

export async function deleteNote(
  workspaceId: string,
  userId: string,
  noteId: string,
  requestId?: string,
) {
  const existing = await db.note.findFirst({
    where: { id: noteId, workspaceId },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Note not found.", 404);
  }

  await db.note.delete({ where: { id: existing.id } });

  await recordAuditEvent({
    workspaceId,
    actorUserId: userId,
    action: "note.deleted",
    entityType: "note",
    entityId: existing.id,
    result: "SUCCESS",
    requestId,
  });

  return { deleted: true, id: existing.id };
}
