import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import {
  getDashboardLayout,
  getDashboardSnapshot,
  resetDashboardLayout,
  saveDashboardLayout,
} from "@/domains/dashboard/service";
import { buildDefaultDashboardLayout } from "@/domains/dashboard/widgets";

describe("Phase A6 dashboard layout persistence, briefing & cross-tenant isolation (live PostgreSQL)", () => {
  const suffix = randomUUID().slice(0, 8);
  let userAId = "";
  let userBId = "";
  let wsAId = "";
  let wsBId = "";

  beforeAll(async () => {
    const [uA, uB] = await Promise.all([
      db.user.create({ data: { email: `p6-a-${suffix}@test.local`, name: "P6 Alpha" } }),
      db.user.create({ data: { email: `p6-b-${suffix}@test.local`, name: "P6 Beta" } }),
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
      await db.dashboardLayout.deleteMany({ where: { userId: { in: ids } } });
      await db.auditLog.deleteMany({ where: { actorUserId: { in: ids } } });
      await db.activityEvent.deleteMany({ where: { actorUserId: { in: ids } } });
      await db.workspace.deleteMany({ where: { ownerUserId: { in: ids } } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
    }
    await db.$disconnect();
  });

  it("persists and resets layouts independently per device profile", async () => {
    const customDesktop = buildDefaultDashboardLayout().map((w) =>
      w.id === "goal_progress" ? { ...w, visible: false, size: "wide" as const } : w,
    );

    const saved = await saveDashboardLayout(userAId, wsAId, "DESKTOP", customDesktop);
    expect(saved.find((w) => w.id === "goal_progress")?.visible).toBe(false);
    expect(saved.find((w) => w.id === "goal_progress")?.size).toBe("wide");

    const fetchedDesktop = await getDashboardLayout(userAId, wsAId, "DESKTOP");
    expect(fetchedDesktop.find((w) => w.id === "goal_progress")?.visible).toBe(false);

    // MOBILE profile remains independent with the user's default initialWidgets layout
    const fetchedMobile = await getDashboardLayout(userAId, wsAId, "MOBILE");
    expect(fetchedMobile.find((w) => w.id === "goal_progress")?.visible).toBe(true);
    expect(fetchedMobile.find((w) => w.id === "recent_activity")?.visible).toBe(false);

    // Resetting DESKTOP removes saved customization without affecting other profiles
    const resetDesktop = await resetDashboardLayout(userAId, wsAId, "DESKTOP");
    expect(resetDesktop.find((w) => w.id === "goal_progress")?.visible).toBe(true);
  });

  it("builds deterministic briefing from real records and enforces strict cross-tenant isolation", async () => {
    const pastDue = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const futureDue = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await Promise.all([
      db.task.create({
        data: {
          workspaceId: wsAId,
          createdByUserId: userAId,
          title: `Overdue Alpha ${suffix}`,
          priority: "URGENT",
          status: "TODO",
          dueAt: pastDue,
        },
      }),
      db.task.create({
        data: {
          workspaceId: wsAId,
          createdByUserId: userAId,
          title: `Focus Alpha ${suffix}`,
          priority: "HIGH",
          status: "TODO",
          dueAt: futureDue,
        },
      }),
      db.habit.create({
        data: {
          workspaceId: wsAId,
          createdByUserId: userAId,
          title: `Read Alpha ${suffix}`,
          frequencyType: "DAILY",
          startDate: "2026-01-01",
        },
      }),
      db.note.create({
        data: {
          workspaceId: wsAId,
          ownerUserId: userAId,
          title: `Private Alpha Note ${suffix}`,
          content: { version: 1, blocks: [{ id: "b1", type: "paragraph", text: "Secret" }] },
          plainTextIndex: "Secret",
        },
      }),
      db.activityEvent.create({
        data: {
          workspaceId: wsAId,
          actorUserId: userAId,
          action: "task.created",
          entityType: "task",
          entityId: suffix,
        },
      }),
      saveDashboardLayout(
        userAId,
        wsAId,
        "DESKTOP",
        buildDefaultDashboardLayout().map((w) =>
          w.id === "goal_progress" ? { ...w, visible: false } : w,
        ),
      ),
    ]);

    const snapshotA = await getDashboardSnapshot({
      userId: userAId,
      workspaceId: wsAId,
      timezone: "UTC",
      deviceProfile: "DESKTOP",
    });

    expect(
      snapshotA.widgetsData.overdueTasks.some((t) => t.title === `Overdue Alpha ${suffix}`),
    ).toBe(true);
    expect(
      snapshotA.widgetsData.priorityTasks.some((t) => t.title === `Focus Alpha ${suffix}`),
    ).toBe(true);
    expect(
      snapshotA.widgetsData.notes.some((n) => n.title === `Private Alpha Note ${suffix}`),
    ).toBe(true);
    expect(
      snapshotA.briefing.items.some(
        (i) => i.kind === "urgent" && i.label.includes("Overdue Alpha"),
      ),
    ).toBe(true);
    expect(
      snapshotA.briefing.items.some(
        (i) => i.kind === "suggested" && i.label.includes("Focus Alpha"),
      ),
    ).toBe(true);
    expect(snapshotA.briefing.items.some((i) => i.id === "habits-unlogged")).toBe(true);

    // User B sees zero records and none of User A's layout customization
    const snapshotB = await getDashboardSnapshot({
      userId: userBId,
      workspaceId: wsBId,
      timezone: "UTC",
      deviceProfile: "DESKTOP",
    });

    expect(snapshotB.layout.find((w) => w.id === "goal_progress")?.visible).toBe(true);
    expect(snapshotB.widgetsData.overdueTasks).toHaveLength(0);
    expect(snapshotB.widgetsData.priorityTasks).toHaveLength(0);
    expect(snapshotB.widgetsData.habits).toHaveLength(0);
    expect(snapshotB.widgetsData.notes).toHaveLength(0);
    expect(snapshotB.widgetsData.agenda).toHaveLength(0);
    expect(snapshotB.widgetsData.reminders).toHaveLength(0);
    expect(snapshotB.widgetsData.notifications).toHaveLength(0);
    expect(snapshotB.briefing.items).toHaveLength(0);
  });
});
