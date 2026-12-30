import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import {
  createFolder,
  createNote,
  deleteFolder,
  deleteNote,
  getNoteById,
  listNoteVersions,
  listNotes,
  restoreNoteVersion,
  updateFolder,
  updateNote,
} from "@/domains/knowledge/service";

describe("Phase A5 Knowledge folders, notes, versions & cross-tenant isolation (live PostgreSQL)", () => {
  const suffix = randomUUID().slice(0, 8);
  let userAId = "";
  let userBId = "";
  let wsAId = "";
  let wsBId = "";
  let parentFolderId = "";
  let childFolderId = "";
  let noteAId = "";

  beforeAll(async () => {
    const [uA, uB] = await Promise.all([
      db.user.create({ data: { email: `p5-a-${suffix}@test.local`, name: "P5 Alpha" } }),
      db.user.create({ data: { email: `p5-b-${suffix}@test.local`, name: "P5 Beta" } }),
    ]);
    userAId = uA.id;
    userBId = uB.id;
    wsAId = (await ensureUserBootstrapped({ userId: userAId, name: uA.name, email: uA.email }))
      .personalWorkspaceId;
    wsBId = (await ensureUserBootstrapped({ userId: userBId, name: uB.name, email: uB.email }))
      .personalWorkspaceId;
  });

  afterAll(async () => {
    const ids = [userAId, userBId].filter(Boolean);
    if (ids.length > 0) {
      await db.auditLog.deleteMany({ where: { actorUserId: { in: ids } } });
      await db.activityEvent.deleteMany({ where: { actorUserId: { in: ids } } });
      await db.workspace.deleteMany({ where: { ownerUserId: { in: ids } } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
    }
    await db.$disconnect();
  });

  it("prevents duplicate sibling folders, blocks cycles, and preserves notes on folder deletion", async () => {
    const parent = await createFolder(wsAId, userAId, { name: "Projects" });
    parentFolderId = parent.id;
    await expect(createFolder(wsAId, userAId, { name: "projects" })).rejects.toMatchObject({
      code: "CONFLICT",
    });

    const child = await createFolder(wsAId, userAId, {
      name: "NEXUS",
      parentFolderId,
    });
    childFolderId = child.id;

    await expect(
      updateFolder(wsAId, parentFolderId, { parentFolderId: childFolderId }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

    const note = await createNote(wsAId, userAId, {
      title: "Original spec notes",
      folderId: childFolderId,
      isPinned: true,
      tags: ["architecture"],
      content: {
        version: 1,
        blocks: [
          { id: "b1", type: "paragraph", text: "Initial content" },
          { id: "b2", type: "link", label: "Bad", url: "javascript:alert(1)" },
        ],
      },
    });
    noteAId = note.id;
    const link = note.content.blocks.find((b) => b.type === "link");
    expect(link && link.type === "link" ? link.url : null).toBe("");

    // Delete child folder: note survives and moves to parent folder
    await deleteFolder(wsAId, childFolderId);
    const survived = await getNoteById(wsAId, noteAId);
    expect(survived.folderId).toBe(parentFolderId);
  });

  it("tracks version history and restores non-destructively", async () => {
    await updateNote(wsAId, userAId, noteAId, {
      title: "Updated spec notes",
      createVersion: true,
      content: {
        version: 1,
        blocks: [{ id: "b1", type: "paragraph", text: "Version two text" }],
      },
    });

    const versions = await listNoteVersions(wsAId, noteAId);
    expect(versions.length).toBeGreaterThanOrEqual(2);
    const v1 = versions.find((v) => v.versionNumber === 1)!;
    expect(v1.title).toBe("Original spec notes");

    const restored = await restoreNoteVersion(wsAId, userAId, noteAId, v1.id);
    expect(restored.title).toBe("Original spec notes");
    expect(restored.versionCount).toBe(versions.length + 1);
  });

  it("enforces strict cross-tenant isolation across folders, notes, and versions", async () => {
    const bList = await listNotes({ workspaceId: wsBId });
    expect(bList).toHaveLength(0);

    await expect(getNoteById(wsBId, noteAId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(listNoteVersions(wsBId, noteAId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteNote(wsBId, userBId, noteAId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      createNote(wsBId, userBId, {
        title: "Cross-folder inject",
        folderId: parentFolderId,
        isPinned: false,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
