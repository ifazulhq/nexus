import { randomUUID } from "node:crypto";
import { Prisma, type ReminderStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { computeNextOccurrence } from "@/lib/time/recurrence";
import {
  buildReminderNotificationIdempotencyKey,
  isWithinQuietHours,
} from "@/domains/notifications/logic";
import type { CreateReminderInput, SnoozeReminderInput, UpdateReminderInput } from "./schemas";

function formatReminder(reminder: {
  id: string;
  workspaceId: string;
  userId: string;
  eventId: string | null;
  title: string;
  body: string | null;
  dueAt: Date;
  timezone: string;
  recurrenceRule: string | null;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
  channels: Prisma.JsonValue;
  status: ReminderStatus;
  snoozedUntil: Date | null;
  sentAt: Date | null;
  dismissedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    ...reminder,
    dueAt: reminder.dueAt.toISOString(),
    snoozedUntil: reminder.snoozedUntil ? reminder.snoozedUntil.toISOString() : null,
    sentAt: reminder.sentAt ? reminder.sentAt.toISOString() : null,
    dismissedAt: reminder.dismissedAt ? reminder.dismissedAt.toISOString() : null,
    createdAt: reminder.createdAt.toISOString(),
    updatedAt: reminder.updatedAt.toISOString(),
  };
}

export async function listReminders(input: {
  workspaceId: string;
  userId: string;
  status?: ReminderStatus;
}) {
  const rows = await db.reminder.findMany({
    where: {
      workspaceId: input.workspaceId,
      userId: input.userId,
      ...(input.status ? { status: input.status } : {}),
    },
    orderBy: [{ status: "asc" }, { dueAt: "asc" }],
    take: 100,
  });
  return rows.map(formatReminder);
}

export async function createReminder(
  workspaceId: string,
  userId: string,
  input: CreateReminderInput,
) {
  if (input.eventId) {
    const event = await db.calendarEvent.findFirst({
      where: { id: input.eventId, workspaceId },
      select: { id: true },
    });
    if (!event) {
      throw new AppError("NOT_FOUND", "Linked event not found in this workspace.", 404);
    }
  }

  const key = input.idempotencyKey ?? `rem:${userId}:${randomUUID()}`;
  const existingByKey = await db.reminder.findUnique({ where: { idempotencyKey: key } });
  if (existingByKey) {
    if (existingByKey.workspaceId !== workspaceId || existingByKey.userId !== userId) {
      throw new AppError("CONFLICT", "Idempotency key already used.", 409);
    }
    return formatReminder(existingByKey);
  }

  const created = await db.reminder.create({
    data: {
      workspaceId,
      userId,
      eventId: input.eventId ?? null,
      title: input.title,
      body: input.body ?? null,
      dueAt: new Date(input.dueAt),
      timezone: input.timezone,
      recurrenceRule: input.recurrenceRule ? input.recurrenceRule.toUpperCase() : null,
      relatedEntityType: input.relatedEntityType ?? (input.eventId ? "event" : "custom"),
      relatedEntityId: input.relatedEntityId ?? input.eventId ?? null,
      channels: input.channels,
      idempotencyKey: key,
    },
  });

  return formatReminder(created);
}

export async function updateReminder(
  workspaceId: string,
  userId: string,
  reminderId: string,
  input: UpdateReminderInput,
) {
  const existing = await db.reminder.findFirst({
    where: { id: reminderId, workspaceId, userId },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Reminder not found.", 404);
  }

  const updated = await db.reminder.update({
    where: { id: existing.id },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.body !== undefined ? { body: input.body } : {}),
      ...(input.dueAt !== undefined ? { dueAt: new Date(input.dueAt) } : {}),
      ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
      ...(input.recurrenceRule !== undefined
        ? { recurrenceRule: input.recurrenceRule ? input.recurrenceRule.toUpperCase() : null }
        : {}),
    },
  });

  return formatReminder(updated);
}

export async function snoozeReminder(
  workspaceId: string,
  userId: string,
  reminderId: string,
  input: SnoozeReminderInput,
) {
  const existing = await db.reminder.findFirst({
    where: { id: reminderId, workspaceId, userId },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Reminder not found.", 404);
  }

  const target = input.snoozeUntil
    ? new Date(input.snoozeUntil)
    : new Date(Date.now() + (input.minutes ?? 15) * 60_000);

  const updated = await db.reminder.update({
    where: { id: existing.id },
    data: {
      status: "SNOOZED",
      snoozedUntil: target,
      dueAt: target,
    },
  });

  return formatReminder(updated);
}

export async function dismissReminder(workspaceId: string, userId: string, reminderId: string) {
  const existing = await db.reminder.findFirst({
    where: { id: reminderId, workspaceId, userId },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Reminder not found.", 404);
  }

  const updated = await db.reminder.update({
    where: { id: existing.id },
    data: {
      status: "DISMISSED",
      dismissedAt: new Date(),
    },
  });

  return formatReminder(updated);
}

export async function deleteReminder(workspaceId: string, userId: string, reminderId: string) {
  const existing = await db.reminder.findFirst({
    where: { id: reminderId, workspaceId, userId },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Reminder not found.", 404);
  }

  await db.reminder.delete({ where: { id: existing.id } });
  return { deleted: true, id: existing.id };
}

/**
 * Idempotently dispatches due reminders into in-app notifications.
 * Respects per-category preferences and user quiet hours.
 * Invocable on-demand now and directly by the BullMQ worker in Phase C2.
 */
export async function dispatchDueReminders(options?: {
  now?: Date;
  userId?: string;
  workspaceId?: string;
}): Promise<{ dispatched: number; skippedQuietHours: number; skippedDisabled: number }> {
  const now = options?.now ?? new Date();

  const dueReminders = await db.reminder.findMany({
    where: {
      status: { in: ["PENDING", "SNOOZED"] },
      dueAt: { lte: now },
      ...(options?.userId ? { userId: options.userId } : {}),
      ...(options?.workspaceId ? { workspaceId: options.workspaceId } : {}),
    },
    include: {
      user: {
        select: {
          profile: { select: { timezone: true } },
        },
      },
    },
    orderBy: { dueAt: "asc" },
    take: 100,
  });

  let dispatched = 0;
  let skippedQuietHours = 0;
  let skippedDisabled = 0;

  for (const reminder of dueReminders) {
    const category = reminder.relatedEntityType === "task" ? "TASKS" : "SCHEDULE";
    const pref = await db.notificationPreference.findUnique({
      where: {
        userId_category: { userId: reminder.userId, category },
      },
    });

    if (pref && !pref.inAppEnabled) {
      skippedDisabled += 1;
      continue;
    }

    const tz = reminder.user.profile?.timezone ?? reminder.timezone ?? "UTC";
    if (
      pref &&
      isWithinQuietHours({
        now,
        timezone: tz,
        enabled: pref.quietHoursEnabled,
        startHHMM: pref.quietHoursStart,
        endHHMM: pref.quietHoursEnd,
      })
    ) {
      skippedQuietHours += 1;
      continue;
    }

    const notifKey = buildReminderNotificationIdempotencyKey(
      reminder.id,
      reminder.dueAt.toISOString(),
    );

    const outcome = await db.$transaction(async (tx) => {
      const existingNotif = await tx.notification.findUnique({
        where: { idempotencyKey: notifKey },
        select: { id: true },
      });

      let createdNotif = false;
      if (!existingNotif) {
        await tx.notification.create({
          data: {
            workspaceId: reminder.workspaceId,
            userId: reminder.userId,
            category,
            title: reminder.title,
            body: reminder.body,
            relatedEntityType: reminder.relatedEntityType,
            relatedEntityId: reminder.relatedEntityId,
            deepLink: reminder.relatedEntityType === "task" ? "/tasks" : "/schedule",
            idempotencyKey: notifKey,
          },
        });
        createdNotif = true;
      }

      await tx.reminder.update({
        where: { id: reminder.id },
        data: { status: "SENT", sentAt: now },
      });

      if (reminder.recurrenceRule) {
        const nextDue = computeNextOccurrence(
          reminder.dueAt,
          reminder.recurrenceRule,
          reminder.timezone,
        );
        if (nextDue) {
          const nextKey = `rem-next:${reminder.id}:${nextDue.toISOString()}`;
          await tx.reminder.upsert({
            where: { idempotencyKey: nextKey },
            update: {},
            create: {
              workspaceId: reminder.workspaceId,
              userId: reminder.userId,
              eventId: reminder.eventId,
              title: reminder.title,
              body: reminder.body,
              dueAt: nextDue,
              timezone: reminder.timezone,
              recurrenceRule: reminder.recurrenceRule,
              relatedEntityType: reminder.relatedEntityType,
              relatedEntityId: reminder.relatedEntityId,
              channels: reminder.channels ?? ["in_app"],
              idempotencyKey: nextKey,
            },
          });
        }
      }

      return createdNotif;
    });

    if (outcome) dispatched += 1;
  }

  return { dispatched, skippedQuietHours, skippedDisabled };
}
