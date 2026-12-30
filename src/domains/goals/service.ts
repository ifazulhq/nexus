import { Prisma, type GoalStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordActivityEvent, recordAuditEvent } from "@/lib/audit";
import { calculateGoalProgress } from "./progress";
import type {
  CreateGoalInput,
  CreateMilestoneInput,
  UpdateGoalInput,
  UpdateMilestoneInput,
} from "./schemas";

const goalInclude = {
  milestones: {
    orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }],
  },
  tasks: {
    where: { archivedAt: null, parentTaskId: null },
    select: { id: true, title: true, status: true, priority: true, archivedAt: true },
    orderBy: { createdAt: "desc" as const },
  },
} satisfies Prisma.GoalInclude;

function formatGoal(goal: Prisma.GoalGetPayload<{ include: typeof goalInclude }>) {
  const targetValue = goal.targetValue !== null ? Number(goal.targetValue) : null;
  const currentValue = goal.currentValue !== null ? Number(goal.currentValue) : null;
  const progress = calculateGoalProgress({
    progressMode: goal.progressMode,
    manualProgress: goal.manualProgress,
    targetValue,
    currentValue,
    unit: goal.unit,
    milestones: goal.milestones.map((m) => ({ status: m.status })),
    tasks: goal.tasks.map((t) => ({ status: t.status, archivedAt: t.archivedAt })),
  });

  return {
    id: goal.id,
    workspaceId: goal.workspaceId,
    createdByUserId: goal.createdByUserId,
    title: goal.title,
    description: goal.description,
    category: goal.category,
    status: goal.status,
    targetDate: goal.targetDate ? goal.targetDate.toISOString() : null,
    startedAt: goal.startedAt ? goal.startedAt.toISOString() : null,
    completedAt: goal.completedAt ? goal.completedAt.toISOString() : null,
    progressMode: goal.progressMode,
    manualProgress: goal.manualProgress,
    targetValue,
    currentValue,
    unit: goal.unit,
    progress,
    milestones: goal.milestones.map((m) => ({
      id: m.id,
      goalId: m.goalId,
      title: m.title,
      description: m.description,
      dueAt: m.dueAt ? m.dueAt.toISOString() : null,
      completedAt: m.completedAt ? m.completedAt.toISOString() : null,
      sortOrder: m.sortOrder,
      status: m.status,
    })),
    tasks: goal.tasks.map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      priority: t.priority,
    })),
    createdAt: goal.createdAt.toISOString(),
    updatedAt: goal.updatedAt.toISOString(),
  };
}

export async function listGoals(workspaceId: string, status?: GoalStatus) {
  const goals = await db.goal.findMany({
    where: {
      workspaceId,
      ...(status ? { status } : {}),
    },
    include: goalInclude,
    orderBy: [{ status: "asc" }, { targetDate: "asc" }, { createdAt: "desc" }],
  });

  return goals.map(formatGoal);
}

export async function getGoalById(workspaceId: string, goalId: string) {
  const goal = await db.goal.findFirst({
    where: { id: goalId, workspaceId },
    include: goalInclude,
  });
  if (!goal) {
    throw new AppError("NOT_FOUND", "Goal not found.", 404);
  }
  return formatGoal(goal);
}

export async function createGoal(workspaceId: string, userId: string, input: CreateGoalInput) {
  const goal = await db.goal.create({
    data: {
      workspaceId,
      createdByUserId: userId,
      title: input.title,
      description: input.description ?? null,
      category: input.category ?? null,
      status: input.status,
      targetDate: input.targetDate ? new Date(input.targetDate) : null,
      startedAt: input.status === "ACTIVE" ? new Date() : null,
      completedAt: input.status === "COMPLETED" ? new Date() : null,
      progressMode: input.progressMode,
      manualProgress: input.manualProgress,
      targetValue:
        input.targetValue !== undefined && input.targetValue !== null
          ? new Prisma.Decimal(input.targetValue)
          : null,
      currentValue:
        input.currentValue !== undefined && input.currentValue !== null
          ? new Prisma.Decimal(input.currentValue)
          : null,
      unit: input.unit ?? null,
    },
    include: goalInclude,
  });

  await recordActivityEvent({
    workspaceId,
    actorUserId: userId,
    action: "goal.created",
    entityType: "goal",
    entityId: goal.id,
    metadata: { progressMode: goal.progressMode },
  });

  return formatGoal(goal);
}

export async function updateGoal(
  workspaceId: string,
  userId: string,
  goalId: string,
  input: UpdateGoalInput,
) {
  const existing = await db.goal.findFirst({
    where: { id: goalId, workspaceId },
    select: { id: true, status: true, startedAt: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Goal not found.", 404);
  }

  const updated = await db.goal.update({
    where: { id: existing.id },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.status !== undefined
        ? {
            status: input.status,
            startedAt:
              input.status === "ACTIVE" && !existing.startedAt ? new Date() : existing.startedAt,
            completedAt: input.status === "COMPLETED" ? new Date() : null,
          }
        : {}),
      ...(input.targetDate !== undefined
        ? { targetDate: input.targetDate ? new Date(input.targetDate) : null }
        : {}),
      ...(input.progressMode !== undefined ? { progressMode: input.progressMode } : {}),
      ...(input.manualProgress !== undefined ? { manualProgress: input.manualProgress } : {}),
      ...(input.targetValue !== undefined
        ? {
            targetValue: input.targetValue !== null ? new Prisma.Decimal(input.targetValue) : null,
          }
        : {}),
      ...(input.currentValue !== undefined
        ? {
            currentValue:
              input.currentValue !== null ? new Prisma.Decimal(input.currentValue) : null,
          }
        : {}),
      ...(input.unit !== undefined ? { unit: input.unit } : {}),
    },
    include: goalInclude,
  });

  await recordActivityEvent({
    workspaceId,
    actorUserId: userId,
    action: "goal.updated",
    entityType: "goal",
    entityId: existing.id,
    metadata: { fields: Object.keys(input) },
  });

  return formatGoal(updated);
}

export async function deleteGoal(
  workspaceId: string,
  userId: string,
  goalId: string,
  requestId?: string,
) {
  const existing = await db.goal.findFirst({
    where: { id: goalId, workspaceId },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Goal not found.", 404);
  }

  await db.goal.delete({ where: { id: existing.id } });

  await recordAuditEvent({
    workspaceId,
    actorUserId: userId,
    action: "goal.deleted",
    entityType: "goal",
    entityId: existing.id,
    result: "SUCCESS",
    requestId,
  });

  return { deleted: true, id: existing.id };
}

export async function addMilestone(
  workspaceId: string,
  userId: string,
  goalId: string,
  input: CreateMilestoneInput,
) {
  const goal = await db.goal.findFirst({
    where: { id: goalId, workspaceId },
    select: { id: true, _count: { select: { milestones: true } } },
  });
  if (!goal) {
    throw new AppError("NOT_FOUND", "Goal not found.", 404);
  }

  const milestone = await db.milestone.create({
    data: {
      goalId: goal.id,
      title: input.title,
      description: input.description ?? null,
      dueAt: input.dueAt ? new Date(input.dueAt) : null,
      sortOrder: input.sortOrder ?? goal._count.milestones,
    },
  });

  await recordActivityEvent({
    workspaceId,
    actorUserId: userId,
    action: "milestone.created",
    entityType: "milestone",
    entityId: milestone.id,
    metadata: { goalId: goal.id },
  });

  return {
    ...milestone,
    dueAt: milestone.dueAt ? milestone.dueAt.toISOString() : null,
    completedAt: milestone.completedAt ? milestone.completedAt.toISOString() : null,
  };
}

export async function updateMilestone(
  workspaceId: string,
  goalId: string,
  milestoneId: string,
  input: UpdateMilestoneInput,
) {
  const milestone = await db.milestone.findFirst({
    where: { id: milestoneId, goalId, goal: { workspaceId } },
    select: { id: true, status: true },
  });
  if (!milestone) {
    throw new AppError("NOT_FOUND", "Milestone not found.", 404);
  }

  const updated = await db.milestone.update({
    where: { id: milestone.id },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.dueAt !== undefined ? { dueAt: input.dueAt ? new Date(input.dueAt) : null } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      ...(input.status !== undefined
        ? {
            status: input.status,
            completedAt: input.status === "COMPLETED" ? new Date() : null,
          }
        : {}),
    },
  });

  return {
    ...updated,
    dueAt: updated.dueAt ? updated.dueAt.toISOString() : null,
    completedAt: updated.completedAt ? updated.completedAt.toISOString() : null,
  };
}

export async function deleteMilestone(workspaceId: string, goalId: string, milestoneId: string) {
  const milestone = await db.milestone.findFirst({
    where: { id: milestoneId, goalId, goal: { workspaceId } },
    select: { id: true },
  });
  if (!milestone) {
    throw new AppError("NOT_FOUND", "Milestone not found.", 404);
  }

  await db.milestone.delete({ where: { id: milestone.id } });
  return { deleted: true, id: milestone.id };
}
