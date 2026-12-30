import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import {
  bulkUpdateTasks,
  completeOrReopenTask,
  createTask,
  deleteTask,
  duplicateTask,
  getTaskById,
  listTasks,
  updateTask,
} from "@/domains/tasks/service";
import {
  addMilestone,
  createGoal,
  deleteGoal,
  getGoalById,
  updateMilestone,
} from "@/domains/goals/service";
import { createHabit, deleteHabit, listHabits, upsertHabitEntry } from "@/domains/habits/service";

describe("Phase A3 productivity domain & cross-tenant isolation (live PostgreSQL)", () => {
  const suffix = randomUUID().slice(0, 8);
  let userAId = "";
  let userBId = "";
  let wsAId = "";
  let wsBId = "";
  let goalAId = "";
  let milestoneAId = "";
  let taskAId = "";
  let habitAId = "";

  beforeAll(async () => {
    const [uA, uB] = await Promise.all([
      db.user.create({ data: { email: `p3-a-${suffix}@test.local`, name: "P3 Alpha" } }),
      db.user.create({ data: { email: `p3-b-${suffix}@test.local`, name: "P3 Beta" } }),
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

  it("creates goals/milestones and calculates deterministic progress", async () => {
    const goal = await createGoal(wsAId, userAId, {
      title: "Launch Alpha",
      status: "ACTIVE",
      progressMode: "MILESTONES",
      manualProgress: 0,
    });
    goalAId = goal.id;
    const ms = await addMilestone(wsAId, userAId, goalAId, { title: "Ship schema" });
    milestoneAId = ms.id;
    await addMilestone(wsAId, userAId, goalAId, { title: "Ship UI" });
    await updateMilestone(wsAId, goalAId, milestoneAId, { status: "COMPLETED" });

    const fetched = await getGoalById(wsAId, goalAId);
    expect(fetched.progress.percent).toBe(50);
    expect(fetched.progress.numerator).toBe(1);
    expect(fetched.progress.denominator).toBe(2);
  });

  it("creates recurring task, duplicates it, and spawns next occurrence on complete", async () => {
    const task = await createTask(wsAId, userAId, {
      title: "Weekly review",
      status: "TODO",
      priority: "HIGH",
      dueAt: "2026-03-07T14:00:00.000Z",
      timezone: "America/New_York",
      recurrenceRule: "DAILY",
      goalId: goalAId,
      tags: ["planning"],
    });
    taskAId = task.id;
    expect(task.tags.map((t) => t.name)).toContain("planning");

    const dup = await duplicateTask(wsAId, userAId, taskAId);
    expect(dup.title).toContain("(copy)");

    const completed = await completeOrReopenTask(wsAId, userAId, taskAId);
    expect(completed.task.status).toBe("DONE");
    expect(completed.nextOccurrenceTaskId).toBeTruthy();

    const nextTask = await getTaskById(wsAId, completed.nextOccurrenceTaskId!);
    // Preserved 09:00 local wall-clock across US DST spring-forward
    expect(nextTask.dueAt).toBe("2026-03-08T13:00:00.000Z");
  });

  it("enforces habit entry uniqueness per (habitId, localDate)", async () => {
    const habit = await createHabit(
      wsAId,
      userAId,
      {
        title: "Read 20 min",
        frequencyType: "DAILY",
        frequencyConfig: {},
        startDate: "2026-03-01",
      },
      "UTC",
    );
    habitAId = habit.id;

    await upsertHabitEntry(wsAId, userAId, habitAId, {
      localDate: "2026-03-05",
      status: "COMPLETED",
    });
    await upsertHabitEntry(wsAId, userAId, habitAId, {
      localDate: "2026-03-05",
      status: "SKIPPED",
    });

    const entries = await db.habitEntry.findMany({
      where: { habitId: habitAId, localDate: "2026-03-05" },
    });
    expect(entries).toHaveLength(1);
    expect(entries[0]?.status).toBe("SKIPPED");
  });

  it("blocks User B from reading, linking, bulk-updating, or deleting User A's records", async () => {
    const listB = await listTasks({ workspaceId: wsBId, view: "all" });
    expect(listB.items).toHaveLength(0);

    const habitsB = await listHabits({ workspaceId: wsBId });
    expect(habitsB.items).toHaveLength(0);

    await expect(getTaskById(wsBId, taskAId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(updateTask(wsBId, userBId, taskAId, { title: "Hijack" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(deleteTask(wsBId, userBId, taskAId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      bulkUpdateTasks(wsBId, userBId, { taskIds: [taskAId], action: "delete" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      createTask(wsBId, userBId, {
        title: "Cross-link attempt",
        status: "TODO",
        priority: "LOW",
        timezone: "UTC",
        goalId: goalAId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    await expect(getGoalById(wsBId, goalAId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      updateMilestone(wsBId, goalAId, milestoneAId, { status: "PENDING" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteGoal(wsBId, userBId, goalAId)).rejects.toMatchObject({ code: "NOT_FOUND" });

    await expect(
      upsertHabitEntry(wsBId, userBId, habitAId, {
        localDate: "2026-03-06",
        status: "COMPLETED",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteHabit(wsBId, userBId, habitAId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
