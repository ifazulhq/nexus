import type { NotificationCategory } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { sanitizeDeepLink } from "./logic";
import { ALL_NOTIFICATION_CATEGORIES } from "./schemas";

export async function listNotifications(input: {
  userId: string;
  category?: NotificationCategory;
  unreadOnly?: boolean;
}) {
  const [items, unreadCount] = await Promise.all([
    db.notification.findMany({
      where: {
        userId: input.userId,
        dismissedAt: null,
        ...(input.category ? { category: input.category } : {}),
        ...(input.unreadOnly ? { readAt: null } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.notification.count({
      where: {
        userId: input.userId,
        dismissedAt: null,
        readAt: null,
      },
    }),
  ]);

  return {
    unreadCount,
    items: items.map((n) => ({
      id: n.id,
      workspaceId: n.workspaceId,
      category: n.category,
      title: n.title,
      body: n.body,
      relatedEntityType: n.relatedEntityType,
      relatedEntityId: n.relatedEntityId,
      deepLink: sanitizeDeepLink(n.deepLink),
      readAt: n.readAt ? n.readAt.toISOString() : null,
      createdAt: n.createdAt.toISOString(),
    })),
  };
}

export async function updateNotificationState(
  userId: string,
  notificationId: string,
  action: "mark_read" | "mark_unread" | "dismiss",
) {
  const existing = await db.notification.findFirst({
    where: { id: notificationId, userId },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Notification not found.", 404);
  }

  const now = new Date();
  const updated = await db.notification.update({
    where: { id: existing.id },
    data:
      action === "mark_read"
        ? { readAt: now }
        : action === "mark_unread"
          ? { readAt: null }
          : { dismissedAt: now, readAt: now },
  });

  return {
    id: updated.id,
    readAt: updated.readAt ? updated.readAt.toISOString() : null,
    dismissedAt: updated.dismissedAt ? updated.dismissedAt.toISOString() : null,
  };
}

export async function markAllNotificationsRead(userId: string) {
  const result = await db.notification.updateMany({
    where: { userId, readAt: null, dismissedAt: null },
    data: { readAt: new Date() },
  });
  return { markedRead: result.count };
}

export async function getNotificationPreferences(userId: string) {
  const saved = await db.notificationPreference.findMany({
    where: { userId },
  });
  const byCategory = new Map(saved.map((p) => [p.category, p]));

  return ALL_NOTIFICATION_CATEGORIES.map((category) => {
    const existing = byCategory.get(category);
    return {
      category,
      inAppEnabled: existing?.inAppEnabled ?? true,
      emailEnabled: existing?.emailEnabled ?? false,
      pushEnabled: existing?.pushEnabled ?? false,
      quietHoursEnabled: existing?.quietHoursEnabled ?? false,
      quietHoursStart: existing?.quietHoursStart ?? "22:00",
      quietHoursEnd: existing?.quietHoursEnd ?? "07:00",
    };
  });
}

export async function upsertNotificationPreference(
  userId: string,
  input: {
    category: NotificationCategory;
    inAppEnabled: boolean;
    emailEnabled: boolean;
    pushEnabled: boolean;
    quietHoursEnabled: boolean;
    quietHoursStart: string;
    quietHoursEnd: string;
  },
) {
  return db.notificationPreference.upsert({
    where: { userId_category: { userId, category: input.category } },
    update: {
      inAppEnabled: input.inAppEnabled,
      emailEnabled: input.emailEnabled,
      pushEnabled: input.pushEnabled,
      quietHoursEnabled: input.quietHoursEnabled,
      quietHoursStart: input.quietHoursStart,
      quietHoursEnd: input.quietHoursEnd,
    },
    create: {
      userId,
      ...input,
    },
  });
}
