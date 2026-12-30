import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import { searchWorkspace } from "@/domains/search/service";

describe("Phase B3 Universal Search & privacy/cross-tenant isolation (live PostgreSQL)", () => {
  const suffix = randomUUID().slice(0, 8);
  const marker = `nebula${suffix}`;
  let userAId = "";
  let userBId = "";
  let wsAId = "";
  let wsBId = "";
  let sharedWsId = "";
  let folderAId = "";

  beforeAll(async () => {
    const [uA, uB] = await Promise.all([
      db.user.create({ data: { email: `b3-a-${suffix}@test.local`, name: "B3 Alpha" } }),
      db.user.create({ data: { email: `b3-b-${suffix}@test.local`, name: "B3 Beta" } }),
    ]);
    userAId = uA.id;
    userBId = uB.id;
    wsAId = (await ensureUserBootstrapped({ userId: userAId, name: uA.name, email: uA.email }))
      .personalWorkspaceId;
    wsBId = (await ensureUserBootstrapped({ userId: userBId, name: uB.name, email: uB.email }))
      .personalWorkspaceId;

    const shared = await db.workspace.create({
      data: {
        name: `Shared B3 ${suffix}`,
        slug: `shared-b3-${suffix}`,
        type: "SHARED",
        ownerUserId: userAId,
        members: {
          create: [
            { userId: userAId, role: "OWNER", status: "ACTIVE" },
            { userId: userBId, role: "MEMBER", status: "ACTIVE" },
          ],
        },
      },
    });
    sharedWsId = shared.id;

    const folder = await db.folder.create({
      data: { workspaceId: wsAId, ownerUserId: userAId, name: `Folder ${suffix}` },
    });
    folderAId = folder.id;

    const now = new Date("2026-12-20T12:00:00.000Z");
    await Promise.all([
      db.task.create({
        data: { workspaceId: wsAId, createdByUserId: userAId, title: `Task ${marker}`, dueAt: now },
      }),
      db.goal.create({
        data: { workspaceId: wsAId, createdByUserId: userAId, title: `Goal ${marker}` },
      }),
      db.habit.create({
        data: {
          workspaceId: wsAId,
          createdByUserId: userAId,
          title: `Habit ${marker}`,
          startDate: "2026-01-01",
        },
      }),
      db.calendarEvent.create({
        data: {
          workspaceId: wsAId,
          createdByUserId: userAId,
          title: `Event ${marker}`,
          startAt: now,
          endAt: new Date(now.getTime() + 3600_000),
        },
      }),
      db.reminder.create({
        data: {
          workspaceId: sharedWsId,
          userId: userAId,
          title: `Private Reminder ${marker}`,
          dueAt: now,
          idempotencyKey: `rem-${suffix}`,
        },
      }),
      db.transaction.create({
        data: {
          workspaceId: sharedWsId,
          ownerUserId: userAId,
          type: "EXPENSE",
          amount: "42.0000",
          currency: "USD",
          merchant: `Private Merchant ${marker}`,
          occurredAt: now,
        },
      }),
      db.subscription.create({
        data: {
          workspaceId: sharedWsId,
          ownerUserId: userAId,
          name: `Private Sub ${marker}`,
          amount: "9.9900",
          currency: "USD",
          nextBillingAt: now,
        },
      }),
      db.note.create({
        data: {
          workspaceId: wsAId,
          ownerUserId: userAId,
          folderId: folderAId,
          title: `Note ${marker}`,
          content: { version: 1, blocks: [] },
          plainTextIndex: `Inside note ${marker}`,
        },
      }),
      db.document.create({
        data: {
          workspaceId: sharedWsId,
          ownerUserId: userAId,
          originalName: `private-doc-${marker}.txt`,
          mimeType: "text/plain",
          extension: ".txt",
          sizeBytes: 12,
          storageKey: `test-b3/${suffix}.bin`,
          checksum: "abc123",
          extractedText: `Private doc body ${marker}`,
        },
      }),
    ]);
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

  it("finds authorized matches across domains and applies type and folder filters", async () => {
    const allA = await searchWorkspace({
      workspaceId: wsAId,
      userId: userAId,
      query: marker,
    });
    expect(allA.results.map((r) => r.type).sort()).toEqual([
      "event",
      "goal",
      "habit",
      "note",
      "task",
    ]);

    const onlyFolderNotes = await searchWorkspace({
      workspaceId: wsAId,
      userId: userAId,
      query: marker,
      folderId: folderAId,
    });
    expect(onlyFolderNotes.results).toHaveLength(1);
    expect(onlyFolderNotes.results[0]?.type).toBe("note");

    const sharedA = await searchWorkspace({
      workspaceId: sharedWsId,
      userId: userAId,
      query: marker,
    });
    expect(sharedA.results.map((r) => r.type).sort()).toEqual([
      "document",
      "reminder",
      "subscription",
      "transaction",
    ]);

    const onlyTx = await searchWorkspace({
      workspaceId: sharedWsId,
      userId: userAId,
      query: marker,
      types: ["transaction"],
    });
    expect(onlyTx.results).toHaveLength(1);
    expect(onlyTx.results[0]?.type).toBe("transaction");
  });

  it("prevents cross-tenant and same-workspace private record leakage", async () => {
    // User B in personal workspace sees zero records from User A
    const bOwn = await searchWorkspace({
      workspaceId: wsBId,
      userId: userBId,
      query: marker,
    });
    expect(bOwn.results).toHaveLength(0);

    // User B even inside the SAME SHARED workspace sees ZERO of User A's private reminders, finance, or docs
    const bShared = await searchWorkspace({
      workspaceId: sharedWsId,
      userId: userBId,
      query: marker,
    });
    expect(bShared.results).toHaveLength(0);
  });
});
