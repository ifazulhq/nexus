import { Prisma, type TaskPriority, type TaskStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordActivityEvent, recordAuditEvent } from "@/lib/audit";
import {
  computeNextOccurrence,
  getLocalDateString,
  getLocalDayBoundsUtc,
} from "@/lib/time/recurrence";
import type { BulkTaskInput, CreateTaskInput, TaskView, UpdateTaskInput } from "./schemas";

const taskInclude = {
  tags: {
    include: {
      tag: { select: { id: true, name: true, color: true } },
    },
  },
  goal: {
    select: { id: true, title: true, status: true },
  },
  subtasks: {
    where: { archivedAt: null },
    select: {
      id: true,
      title: true,
      status: true,
      priority: true,
      dueAt: true,
      completedAt: true,
      sortOrder: true,
    },
    orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }],
  },
} satisfies Prisma.TaskInclude;

function normalizeTags(raw: string[] | undefined): string[] {
  if (!raw) return [];
  const unique = new Set<string>();
  for (const tag of raw) {
    const clean = tag.trim().toLowerCase();
    if (clean) unique.add(clean);
  }
  return [...unique];
}

async function assertGoalInWorkspace(workspaceId: string, goalId: string | null | undefined) {
  if (!goalId) return;
  const goal = await db.goal.findFirst({
    where: { id: goalId, workspaceId },
    select: { id: true },
  });
  if (!goal) {
    throw new AppError("NOT_FOUND", "Linked goal not found in this workspace.", 404);
  }
}

async function assertParentTaskInWorkspace(
  workspaceId: string,
  parentTaskId: string | null | undefined,
  selfTaskId?: string,
) {
  if (!parentTaskId) return;
  if (selfTaskId && parentTaskId === selfTaskId) {
    throw new AppError("VALIDATION_ERROR", "A task cannot be its own parent.", 400);
  }
  const parent = await db.task.findFirst({
    where: { id: parentTaskId, workspaceId },
    select: { id: true, parentTaskId: true },
  });
  if (!parent) {
    throw new AppError("NOT_FOUND", "Parent task not found in this workspace.", 404);
  }
  if (parent.parentTaskId) {
    throw new AppError("VALIDATION_ERROR", "Subtasks support one nesting level.", 400);
  }
}

export async function listTasks(input: {
  workspaceId: string;
  view?: TaskView;
  status?: TaskStatus;
  priority?: TaskPriority;
  goalId?: string;
  tag?: string;
  q?: string;
  timezone?: string;
  cursor?: string;
  limit?: number;
}) {
  const limit = Math.max(1, Math.min(100, input.limit ?? 50));
  const tz = input.timezone || "UTC";
  const now = new Date();
  const todayLocal = getLocalDateString(now, tz);
  const { startUtc: todayStart, endUtc: todayEnd } = getLocalDayBoundsUtc(todayLocal, tz);

  const where: Prisma.TaskWhereInput = {
    workspaceId: input.workspaceId,
    // Show top-level tasks in primary views; subtasks nest inside their parent card
    parentTaskId: null,
  };

  switch (input.view ?? "all") {
    case "inbox":
      where.archivedAt = null;
      where.status = "INBOX";
      break;
    case "today":
      where.archivedAt = null;
      where.status = { notIn: ["DONE", "CANCELLED"] };
      where.dueAt = { gte: todayStart, lt: todayEnd };
      break;
    case "upcoming":
      where.archivedAt = null;
      where.status = { notIn: ["DONE", "CANCELLED"] };
      where.dueAt = { gte: todayEnd };
      break;
    case "overdue":
      where.archivedAt = null;
      where.status = { notIn: ["DONE", "CANCELLED"] };
      where.dueAt = { lt: todayStart };
      break;
    case "completed":
      where.archivedAt = null;
      where.status = "DONE";
      break;
    case "by_goal":
      where.archivedAt = null;
      where.goalId = input.goalId ? input.goalId : { not: null };
      break;
    case "archived":
      where.archivedAt = { not: null };
      break;
    case "all":
      where.archivedAt = null;
      break;
  }

  if (input.status) where.status = input.status;
  if (input.priority) where.priority = input.priority;
  if (input.goalId && input.view !== "by_goal") where.goalId = input.goalId;
  if (input.tag) {
    where.tags = {
      some: {
        tag: { name: input.tag.trim().toLowerCase() },
      },
    };
  }
  if (input.q && input.q.trim().length > 0) {
    const query = input.q.trim();
    where.OR = [
      { title: { contains: query, mode: "insensitive" } },
      { description: { contains: query, mode: "insensitive" } },
    ];
  }

  const rows = await db.task.findMany({
    where,
    include: taskInclude,
    orderBy: [{ dueAt: "asc" }, { sortOrder: "asc" }, { createdAt: "desc" }],
    take: limit + 1,
    ...(input.cursor ? { skip: 1, cursor: { id: input.cursor } } : {}),
  });

  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore ? (items[items.length - 1]?.id ?? null) : null;

  return {
    items: items.map(formatTask),
    nextCursor,
    hasMore,
  };
}

function formatTask(task: Prisma.TaskGetPayload<{ include: typeof taskInclude }>) {
  return {
    id: task.id,
    workspaceId: task.workspaceId,
    createdByUserId: task.createdByUserId,
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    dueAt: task.dueAt ? task.dueAt.toISOString() : null,
    startAt: task.startAt ? task.startAt.toISOString() : null,
    completedAt: task.completedAt ? task.completedAt.toISOString() : null,
    timezone: task.timezone,
    recurrenceRule: task.recurrenceRule,
    parentTaskId: task.parentTaskId,
    goalId: task.goalId,
    goal: task.goal,
    sortOrder: task.sortOrder,
    archivedAt: task.archivedAt ? task.archivedAt.toISOString() : null,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
    tags: task.tags.map((t) => t.tag),
    subtasks: task.subtasks.map((s) => ({
      ...s,
      dueAt: s.dueAt ? s.dueAt.toISOString() : null,
      completedAt: s.completedAt ? s.completedAt.toISOString() : null,
    })),
  };
}

export async function getTaskById(workspaceId: string, taskId: string) {
  const task = await db.task.findFirst({
    where: { id: taskId, workspaceId },
    include: taskInclude,
  });
  if (!task) {
    throw new AppError("NOT_FOUND", "Task not found.", 404);
  }
  return formatTask(task);
}

export async function createTask(
  workspaceId: string,
  userId: string,
  input: CreateTaskInput,
  requestId?: string,
) {
  await Promise.all([
    assertGoalInWorkspace(workspaceId, input.goalId),
    assertParentTaskInWorkspace(workspaceId, input.parentTaskId),
  ]);

  const tagNames = normalizeTags(input.tags);

  const created = await db.$transaction(async (tx) => {
    const task = await tx.task.create({
      data: {
        workspaceId,
        createdByUserId: userId,
        title: input.title,
        description: input.description ?? null,
        status: input.status,
        priority: input.priority,
        dueAt: input.dueAt ? new Date(input.dueAt) : null,
        startAt: input.startAt ? new Date(input.startAt) : null,
        completedAt: input.status === "DONE" ? new Date() : null,
        timezone: input.timezone,
        recurrenceRule: input.recurrenceRule ? input.recurrenceRule.toUpperCase() : null,
        parentTaskId: input.parentTaskId ?? null,
        goalId: input.goalId ?? null,
      },
    });

    for (const name of tagNames) {
      const tag = await tx.tag.upsert({
        where: { workspaceId_name: { workspaceId, name } },
        update: {},
        create: { workspaceId, name },
      });
      await tx.taskTag.create({
        data: { taskId: task.id, tagId: tag.id },
      });
    }

    return tx.task.findUniqueOrThrow({
      where: { id: task.id },
      include: taskInclude,
    });
  });

  await recordActivityEvent({
    workspaceId,
    actorUserId: userId,
    action: "task.created",
    entityType: "task",
    entityId: created.id,
    metadata: { status: created.status, priority: created.priority },
  });

  if (requestId) {
    await recordAuditEvent({
      workspaceId,
      actorUserId: userId,
      action: "task.created",
      entityType: "task",
      entityId: created.id,
      result: "SUCCESS",
      requestId,
    });
  }

  return formatTask(created);
}

export async function updateTask(
  workspaceId: string,
  userId: string,
  taskId: string,
  input: UpdateTaskInput,
) {
  const existing = await db.task.findFirst({
    where: { id: taskId, workspaceId },
    select: { id: true, status: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Task not found.", 404);
  }

  if (input.goalId !== undefined) {
    await assertGoalInWorkspace(workspaceId, input.goalId);
  }
  if (input.parentTaskId !== undefined) {
    await assertParentTaskInWorkspace(workspaceId, input.parentTaskId, taskId);
  }

  const tagNames = input.tags !== undefined ? normalizeTags(input.tags) : undefined;

  const updated = await db.$transaction(async (tx) => {
    await tx.task.update({
      where: { id: existing.id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.status !== undefined
          ? {
              status: input.status,
              completedAt:
                input.status === "DONE"
                  ? existing.status === "DONE"
                    ? undefined
                    : new Date()
                  : null,
            }
          : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.dueAt !== undefined ? { dueAt: input.dueAt ? new Date(input.dueAt) : null } : {}),
        ...(input.startAt !== undefined
          ? { startAt: input.startAt ? new Date(input.startAt) : null }
          : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.recurrenceRule !== undefined
          ? {
              recurrenceRule: input.recurrenceRule ? input.recurrenceRule.toUpperCase() : null,
            }
          : {}),
        ...(input.parentTaskId !== undefined ? { parentTaskId: input.parentTaskId } : {}),
        ...(input.goalId !== undefined ? { goalId: input.goalId } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        ...(input.archived !== undefined ? { archivedAt: input.archived ? new Date() : null } : {}),
      },
    });

    if (tagNames !== undefined) {
      await tx.taskTag.deleteMany({ where: { taskId: existing.id } });
      for (const name of tagNames) {
        const tag = await tx.tag.upsert({
          where: { workspaceId_name: { workspaceId, name } },
          update: {},
          create: { workspaceId, name },
        });
        await tx.taskTag.create({ data: { taskId: existing.id, tagId: tag.id } });
      }
    }

    return tx.task.findUniqueOrThrow({ where: { id: existing.id }, include: taskInclude });
  });

  await recordActivityEvent({
    workspaceId,
    actorUserId: userId,
    action: "task.updated",
    entityType: "task",
    entityId: existing.id,
    metadata: { fields: Object.keys(input) },
  });

  return formatTask(updated);
}

/**
 * Toggles a task between DONE and TODO.
 * Completing a recurring task spawns the next DST-safe occurrence in the same transaction.
 */
export async function completeOrReopenTask(workspaceId: string, userId: string, taskId: string) {
  const existing = await db.task.findFirst({
    where: { id: taskId, workspaceId },
    include: { tags: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Task not found.", 404);
  }

  const markingDone = existing.status !== "DONE";

  const result = await db.$transaction(async (tx) => {
    const updated = await tx.task.update({
      where: { id: existing.id },
      data: {
        status: markingDone ? "DONE" : "TODO",
        completedAt: markingDone ? new Date() : null,
      },
      include: taskInclude,
    });

    let nextTaskId: string | null = null;
    if (markingDone && existing.recurrenceRule && !existing.parentTaskId) {
      const anchor = existing.dueAt ?? new Date();
      const nextDue = computeNextOccurrence(anchor, existing.recurrenceRule, existing.timezone);
      if (nextDue) {
        const spawned = await tx.task.create({
          data: {
            workspaceId: existing.workspaceId,
            createdByUserId: userId,
            title: existing.title,
            description: existing.description,
            status: "TODO",
            priority: existing.priority,
            dueAt: nextDue,
            timezone: existing.timezone,
            recurrenceRule: existing.recurrenceRule,
            goalId: existing.goalId,
          },
        });
        nextTaskId = spawned.id;
        for (const t of existing.tags) {
          await tx.taskTag.create({ data: { taskId: spawned.id, tagId: t.tagId } });
        }
      }
    }

    return { updated, nextTaskId };
  });

  await recordActivityEvent({
    workspaceId,
    actorUserId: userId,
    action: markingDone ? "task.completed" : "task.reopened",
    entityType: "task",
    entityId: existing.id,
    metadata: { spawnedNextTaskId: result.nextTaskId },
  });

  return {
    task: formatTask(result.updated),
    nextOccurrenceTaskId: result.nextTaskId,
  };
}

export async function duplicateTask(workspaceId: string, userId: string, taskId: string) {
  const existing = await db.task.findFirst({
    where: { id: taskId, workspaceId },
    include: { tags: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Task not found.", 404);
  }

  const copy = await db.$transaction(async (tx) => {
    const task = await tx.task.create({
      data: {
        workspaceId,
        createdByUserId: userId,
        title: `${existing.title} (copy)`,
        description: existing.description,
        status: existing.status === "DONE" ? "TODO" : existing.status,
        priority: existing.priority,
        dueAt: existing.dueAt,
        startAt: existing.startAt,
        timezone: existing.timezone,
        recurrenceRule: existing.recurrenceRule,
        parentTaskId: existing.parentTaskId,
        goalId: existing.goalId,
      },
    });
    for (const tag of existing.tags) {
      await tx.taskTag.create({ data: { taskId: task.id, tagId: tag.tagId } });
    }
    return tx.task.findUniqueOrThrow({ where: { id: task.id }, include: taskInclude });
  });

  await recordActivityEvent({
    workspaceId,
    actorUserId: userId,
    action: "task.duplicated",
    entityType: "task",
    entityId: copy.id,
    metadata: { sourceTaskId: existing.id },
  });

  return formatTask(copy);
}

export async function deleteTask(
  workspaceId: string,
  userId: string,
  taskId: string,
  requestId?: string,
) {
  const existing = await db.task.findFirst({
    where: { id: taskId, workspaceId },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Task not found.", 404);
  }

  await db.task.delete({ where: { id: existing.id } });

  await recordAuditEvent({
    workspaceId,
    actorUserId: userId,
    action: "task.deleted",
    entityType: "task",
    entityId: existing.id,
    result: "SUCCESS",
    requestId,
  });

  return { deleted: true, id: existing.id };
}

export async function bulkUpdateTasks(
  workspaceId: string,
  userId: string,
  input: BulkTaskInput,
  requestId?: string,
) {
  // Strictly restrict mutation to tasks belonging to this authorized workspace
  const matching = await db.task.findMany({
    where: { workspaceId, id: { in: input.taskIds } },
    select: { id: true },
  });
  const allowedIds = matching.map((t) => t.id);
  if (allowedIds.length === 0) {
    throw new AppError("NOT_FOUND", "No matching tasks found in this workspace.", 404);
  }

  let affected = 0;
  if (input.action === "set_status") {
    if (!input.status) {
      throw new AppError("VALIDATION_ERROR", "Status is required for set_status.", 400);
    }
    const res = await db.task.updateMany({
      where: { workspaceId, id: { in: allowedIds } },
      data: {
        status: input.status,
        completedAt: input.status === "DONE" ? new Date() : null,
      },
    });
    affected = res.count;
  } else if (input.action === "set_priority") {
    if (!input.priority) {
      throw new AppError("VALIDATION_ERROR", "Priority is required for set_priority.", 400);
    }
    const res = await db.task.updateMany({
      where: { workspaceId, id: { in: allowedIds } },
      data: { priority: input.priority },
    });
    affected = res.count;
  } else if (input.action === "set_due_date") {
    const res = await db.task.updateMany({
      where: { workspaceId, id: { in: allowedIds } },
      data: { dueAt: input.dueAt ? new Date(input.dueAt) : null },
    });
    affected = res.count;
  } else if (input.action === "archive") {
    const res = await db.task.updateMany({
      where: { workspaceId, id: { in: allowedIds } },
      data: { archivedAt: new Date() },
    });
    affected = res.count;
  } else if (input.action === "restore") {
    const res = await db.task.updateMany({
      where: { workspaceId, id: { in: allowedIds } },
      data: { archivedAt: null },
    });
    affected = res.count;
  } else if (input.action === "delete") {
    const res = await db.task.deleteMany({
      where: { workspaceId, id: { in: allowedIds } },
    });
    affected = res.count;
    await recordAuditEvent({
      workspaceId,
      actorUserId: userId,
      action: "task.bulk_deleted",
      entityType: "task",
      result: "SUCCESS",
      requestId,
      metadata: { count: affected },
    });
  }

  return { action: input.action, affected };
}
