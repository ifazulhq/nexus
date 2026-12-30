import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import { createTask } from "@/domains/tasks/service";
import {
  createEvent,
  deleteEvent,
  getEventById,
  scheduleTaskAsTimeBlock,
} from "@/domains/calendar/service";
import { createReminder, deleteReminder, dispatchDueReminders } from "@/domains/reminders/service";
import {
  listNotifications,
  updateNotificationState,
  upsertNotificationPreference,
} from "@/domains/notifications/service";

describe("Phase A4 calendar, reminders, notifications & cross-tenant isolation (live PostgreSQL)", () => {
  const suffix = randomUUID().slice(0, 8);
  let userAId = "";
  let userBId = "";
  let wsAId = "";
  let wsBId = "";
  let eventAId = "";
  let reminderAId = "";
  let notificationAId = "";
  let taskAId = "";

  beforeAll(async () => {
    const [uA, uB] = await Promise.all([
      db.user.create({ data: { email: `p4-a-${suffix}@test.local`, name: "P4 Alpha" } }),
      db.user.create({ data: { email: `p4-b-${suffix}@test.local`, name: "P4 Beta" } }),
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

  it("creates events, converts tasks to time blocks, and dispatches reminders idempotently", async () => {
    const task = await createTask(wsAId, userAId, {
      title: "Focus block task",
      status: "TODO",
      priority: "HIGH",
      timezone: "UTC",
    });
    taskAId = task.id;

    const scheduled = await scheduleTaskAsTimeBlock(wsAId, userAId, taskAId, {
      startAt: "2026-04-01T10:00:00.000Z",
      endAt: "2026-04-01T11:00:00.000Z",
      timezone: "UTC",
      reminderMinutesBefore: 15,
    });
    eventAId = scheduled.id;
    expect(scheduled.taskId).toBe(taskAId);

    const pastDue = new Date(Date.now() - 5 * 60_000).toISOString();
    const reminder = await createReminder(wsAId, userAId, {
      title: "Pay utility bill",
      dueAt: pastDue,
      timezone: "UTC",
      channels: ["in_app"],
      idempotencyKey: `test-rem-${suffix}`,
    });
    reminderAId = reminder.id;

    // Duplicate create with same idempotencyKey returns existing reminder
    const dup = await createReminder(wsAId, userAId, {
      title: "Pay utility bill",
      dueAt: pastDue,
      timezone: "UTC",
      channels: ["in_app"],
      idempotencyKey: `test-rem-${suffix}`,
    });
    expect(dup.id).toBe(reminderAId);

    // Dispatch twice: delivers both the past scheduled-block reminder and the standalone reminder once
    const firstRun = await dispatchDueReminders({
      userId: userAId,
      workspaceId: wsAId,
      now: new Date(),
    });
    expect(firstRun.dispatched).toBe(2);

    const secondRun = await dispatchDueReminders({
      userId: userAId,
      workspaceId: wsAId,
      now: new Date(),
    });
    expect(secondRun.dispatched).toBe(0);

    const inbox = await listNotifications({ userId: userAId });
    expect(inbox.unreadCount).toBe(2);
    notificationAId = inbox.items[0]!.id;
  });

  it("holds reminder delivery during quiet hours", async () => {
    await upsertNotificationPreference(userAId, {
      category: "SCHEDULE",
      inAppEnabled: true,
      emailEnabled: false,
      pushEnabled: false,
      quietHoursEnabled: true,
      quietHoursStart: "22:00",
      quietHoursEnd: "07:00",
    });

    const quietNow = new Date("2026-04-02T23:00:00.000Z");
    await createReminder(wsAId, userAId, {
      title: "Late night ping",
      dueAt: "2026-04-02T22:30:00.000Z",
      timezone: "UTC",
      channels: ["in_app"],
      idempotencyKey: `quiet-rem-${suffix}`,
    });

    const result = await dispatchDueReminders({
      userId: userAId,
      workspaceId: wsAId,
      now: quietNow,
    });
    expect(result.skippedQuietHours).toBe(1);
    expect(result.dispatched).toBe(0);
  });

  it("enforces strict cross-tenant isolation across events, reminders, and notifications", async () => {
    await expect(getEventById(wsBId, eventAId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteEvent(wsBId, userBId, eventAId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      scheduleTaskAsTimeBlock(wsBId, userBId, taskAId, {
        startAt: "2026-04-03T10:00:00.000Z",
        endAt: "2026-04-03T11:00:00.000Z",
        timezone: "UTC",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    await expect(
      createReminder(wsBId, userBId, {
        title: "Cross-event attach",
        eventId: eventAId,
        dueAt: "2026-04-03T10:00:00.000Z",
        timezone: "UTC",
        channels: ["in_app"],
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteReminder(wsBId, userBId, reminderAId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await expect(
      updateNotificationState(userBId, notificationAId, "mark_read"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    const bInbox = await listNotifications({ userId: userBId });
    expect(bInbox.items).toHaveLength(0);

    // Also verify User A can create standalone event
    const evt = await createEvent(wsAId, userAId, {
      title: "User A private meeting",
      startAt: "2026-04-05T10:00:00.000Z",
      endAt: "2026-04-05T11:00:00.000Z",
      timezone: "UTC",
      isAllDay: false,
      status: "CONFIRMED",
    });
    expect(evt.title).toBe("User A private meeting");
  });
});
