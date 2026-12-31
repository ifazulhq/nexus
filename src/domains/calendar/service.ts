import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordActivityEvent, recordAuditEvent } from "@/lib/audit";
import { expandEventsInRange } from "./logic";
import type { CreateEventInput, ScheduleTaskInput, UpdateEventInput } from "./schemas";

function formatEvent(event: {
  id: string;
  workspaceId: string;
  createdByUserId: string;
  title: string;
  description: string | null;
  location: string | null;
  category: string | null;
  color: string | null;
  startAt: Date;
  endAt: Date;
  timezone: string;
  isAllDay: boolean;
  recurrenceRule: string | null;
  source: "NEXUS" | "INTEGRATION";
  externalProviderId: string | null;
  status: "CONFIRMED" | "TENTATIVE" | "CANCELLED";
  taskId: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    ...event,
    startAt: event.startAt.toISOString(),
    endAt: event.endAt.toISOString(),
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
  };
}

export async function listCalendarOccurrences(input: {
  workspaceId: string;
  from: Date;
  to: Date;
  timezone: string;
}) {
  if (input.to <= input.from) {
    throw new AppError("VALIDATION_ERROR", "'to' must be after 'from'.", 400);
  }
  const maxSpanMs = 366 * 24 * 60 * 60 * 1000;
  if (input.to.getTime() - input.from.getTime() > maxSpanMs) {
    throw new AppError("VALIDATION_ERROR", "Calendar range cannot exceed 366 days.", 400);
  }

  const events = await db.calendarEvent.findMany({
    where: {
      workspaceId: input.workspaceId,
      OR: [
        // Non-recurring overlapping range
        {
          recurrenceRule: null,
          startAt: { lt: input.to },
          endAt: { gt: input.from },
        },
        // Recurring events starting before range end (bounded expansion filters range)
        {
          recurrenceRule: { not: null },
          startAt: { lt: input.to },
        },
      ],
    },
    orderBy: { startAt: "asc" },
  });

  const occurrences = expandEventsInRange(events, input.from, input.to);
  const conflictCount = occurrences.filter((o) => o.conflictIds.length > 0).length;

  return {
    from: input.from.toISOString(),
    to: input.to.toISOString(),
    timezone: input.timezone,
    occurrences,
    conflictCount,
    externalSync: {
      configured: false,
      status: "not_configured" as const,
      message: "Connect Google Calendar or Outlook Calendar from /integrations to enable sync.",
    },
  };
}

export async function getEventById(workspaceId: string, eventId: string) {
  const event = await db.calendarEvent.findFirst({
    where: { id: eventId, workspaceId },
  });
  if (!event) {
    throw new AppError("NOT_FOUND", "Calendar event not found.", 404);
  }
  return formatEvent(event);
}

export async function createEvent(workspaceId: string, userId: string, input: CreateEventInput) {
  if (input.taskId) {
    const task = await db.task.findFirst({
      where: { id: input.taskId, workspaceId },
      select: { id: true },
    });
    if (!task) {
      throw new AppError("NOT_FOUND", "Linked task not found in this workspace.", 404);
    }
  }

  const startAt = new Date(input.startAt);
  const endAt = new Date(input.endAt);

  const event = await db.$transaction(async (tx) => {
    const created = await tx.calendarEvent.create({
      data: {
        workspaceId,
        createdByUserId: userId,
        title: input.title,
        description: input.description ?? null,
        location: input.location ?? null,
        category: input.category ?? null,
        color: input.color ?? null,
        startAt,
        endAt,
        timezone: input.timezone,
        isAllDay: input.isAllDay,
        recurrenceRule: input.recurrenceRule ? input.recurrenceRule.toUpperCase() : null,
        status: input.status,
        taskId: input.taskId ?? null,
      },
    });

    if (input.reminderMinutesBefore !== undefined && input.reminderMinutesBefore !== null) {
      const dueAt = new Date(startAt.getTime() - input.reminderMinutesBefore * 60_000);
      await tx.reminder.create({
        data: {
          workspaceId,
          userId,
          eventId: created.id,
          title: created.title,
          body:
            input.reminderMinutesBefore === 0
              ? "Starting now"
              : `Starts in ${input.reminderMinutesBefore} minutes`,
          dueAt,
          timezone: created.timezone,
          relatedEntityType: "event",
          relatedEntityId: created.id,
          channels: ["in_app"],
          idempotencyKey: `evt:${created.id}:${dueAt.toISOString()}:${randomUUID().slice(0, 8)}`,
        },
      });
    }

    return created;
  });

  await recordActivityEvent({
    workspaceId,
    actorUserId: userId,
    action: "event.created",
    entityType: "calendar_event",
    entityId: event.id,
    metadata: { isAllDay: event.isAllDay, recurring: Boolean(event.recurrenceRule) },
  });

  return formatEvent(event);
}

export async function updateEvent(
  workspaceId: string,
  userId: string,
  eventId: string,
  input: UpdateEventInput,
) {
  const existing = await db.calendarEvent.findFirst({
    where: { id: eventId, workspaceId },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Calendar event not found.", 404);
  }

  const nextStart = input.startAt ? new Date(input.startAt) : existing.startAt;
  const nextEnd = input.endAt ? new Date(input.endAt) : existing.endAt;
  if (nextEnd <= nextStart) {
    throw new AppError("VALIDATION_ERROR", "End time must be after start time.", 400);
  }

  const updated = await db.calendarEvent.update({
    where: { id: existing.id },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.location !== undefined ? { location: input.location } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.color !== undefined ? { color: input.color } : {}),
      startAt: nextStart,
      endAt: nextEnd,
      ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
      ...(input.isAllDay !== undefined ? { isAllDay: input.isAllDay } : {}),
      ...(input.recurrenceRule !== undefined
        ? { recurrenceRule: input.recurrenceRule ? input.recurrenceRule.toUpperCase() : null }
        : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    },
  });

  await recordActivityEvent({
    workspaceId,
    actorUserId: userId,
    action: "event.updated",
    entityType: "calendar_event",
    entityId: updated.id,
    metadata: { fields: Object.keys(input) },
  });

  return formatEvent(updated);
}

export async function deleteEvent(
  workspaceId: string,
  userId: string,
  eventId: string,
  requestId?: string,
) {
  const existing = await db.calendarEvent.findFirst({
    where: { id: eventId, workspaceId },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Calendar event not found.", 404);
  }

  await db.calendarEvent.delete({ where: { id: existing.id } });

  await recordAuditEvent({
    workspaceId,
    actorUserId: userId,
    action: "event.deleted",
    entityType: "calendar_event",
    entityId: existing.id,
    result: "SUCCESS",
    requestId,
  });

  return { deleted: true, id: existing.id };
}

/**
 * Converts an authorized task into a calendar time block linked via `taskId`.
 */
export async function scheduleTaskAsTimeBlock(
  workspaceId: string,
  userId: string,
  taskId: string,
  input: ScheduleTaskInput,
) {
  const task = await db.task.findFirst({
    where: { id: taskId, workspaceId },
    select: { id: true, title: true, description: true },
  });
  if (!task) {
    throw new AppError("NOT_FOUND", "Task not found in this workspace.", 404);
  }

  return createEvent(workspaceId, userId, {
    title: task.title,
    description: task.description,
    category: "Focus block",
    color: "#526DF5",
    startAt: input.startAt,
    endAt: input.endAt,
    timezone: input.timezone,
    isAllDay: false,
    status: "CONFIRMED",
    taskId: task.id,
    reminderMinutesBefore: input.reminderMinutesBefore,
  });
}
