import type { DeviceProfile, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getLocalDateString, getLocalDayBoundsUtc } from "@/lib/time/recurrence";
import { listCalendarOccurrences } from "@/domains/calendar/service";
import { getFinanceSummary } from "@/domains/finance/service";
import { listGoals } from "@/domains/goals/service";
import { listHabits } from "@/domains/habits/service";
import { listNotes } from "@/domains/knowledge/service";
import { listNotifications } from "@/domains/notifications/service";
import { listReminders } from "@/domains/reminders/service";
import {
  buildDefaultDashboardLayout,
  normalizeDashboardLayout,
  type DashboardWidgetConfig,
} from "./widgets";

export interface BriefingItem {
  id: string;
  kind: "urgent" | "suggested";
  label: string;
  sourceLabel: string;
  href: string;
}

export async function getDashboardLayout(
  userId: string,
  workspaceId: string,
  deviceProfile: DeviceProfile = "DESKTOP",
): Promise<DashboardWidgetConfig[]> {
  const [saved, profile] = await Promise.all([
    db.dashboardLayout.findUnique({
      where: {
        userId_workspaceId_deviceProfile: { userId, workspaceId, deviceProfile },
      },
      select: { widgets: true },
    }),
    db.userProfile.findUnique({
      where: { userId },
      select: { initialWidgets: true },
    }),
  ]);

  if (saved) {
    return normalizeDashboardLayout(saved.widgets);
  }

  const preferred = Array.isArray(profile?.initialWidgets)
    ? profile.initialWidgets.filter((x): x is string => typeof x === "string")
    : undefined;
  return buildDefaultDashboardLayout(preferred);
}

export async function saveDashboardLayout(
  userId: string,
  workspaceId: string,
  deviceProfile: DeviceProfile,
  widgets: DashboardWidgetConfig[],
): Promise<DashboardWidgetConfig[]> {
  const normalized = normalizeDashboardLayout(widgets);
  await db.dashboardLayout.upsert({
    where: {
      userId_workspaceId_deviceProfile: { userId, workspaceId, deviceProfile },
    },
    update: { widgets: normalized as unknown as Prisma.InputJsonValue },
    create: {
      userId,
      workspaceId,
      deviceProfile,
      widgets: normalized as unknown as Prisma.InputJsonValue,
    },
  });
  return normalized;
}

export async function resetDashboardLayout(
  userId: string,
  workspaceId: string,
  deviceProfile: DeviceProfile,
): Promise<DashboardWidgetConfig[]> {
  await db.dashboardLayout.deleteMany({
    where: { userId, workspaceId, deviceProfile },
  });
  return getDashboardLayout(userId, workspaceId, deviceProfile);
}

/**
 * Aggregates real persisted data for all dashboard widgets plus a deterministic daily briefing.
 * Never invents missing values or shows disconnected integrations as synchronized.
 */
export async function getDashboardSnapshot(input: {
  userId: string;
  workspaceId: string;
  timezone: string;
  deviceProfile: DeviceProfile;
}) {
  const now = new Date();
  const todayLocal = getLocalDateString(now, input.timezone);
  const { startUtc: todayStart } = getLocalDayBoundsUtc(todayLocal, input.timezone);
  const weekEnd = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const [
    layout,
    priorityTasks,
    overdueTasks,
    goals,
    habitsResult,
    calendar,
    reminders,
    notes,
    financeSummary,
    notifications,
    recentActivity,
  ] = await Promise.all([
    getDashboardLayout(input.userId, input.workspaceId, input.deviceProfile),
    db.task.findMany({
      where: {
        workspaceId: input.workspaceId,
        archivedAt: null,
        parentTaskId: null,
        status: { notIn: ["DONE", "CANCELLED"] },
        priority: { in: ["HIGH", "URGENT"] },
      },
      select: { id: true, title: true, priority: true, status: true, dueAt: true },
      orderBy: [{ priority: "desc" }, { dueAt: "asc" }],
      take: 6,
    }),
    db.task.findMany({
      where: {
        workspaceId: input.workspaceId,
        archivedAt: null,
        parentTaskId: null,
        status: { notIn: ["DONE", "CANCELLED"] },
        dueAt: { lt: todayStart },
      },
      select: { id: true, title: true, priority: true, dueAt: true },
      orderBy: { dueAt: "asc" },
      take: 6,
    }),
    listGoals(input.workspaceId, "ACTIVE"),
    listHabits({ workspaceId: input.workspaceId, timezone: input.timezone }),
    listCalendarOccurrences({
      workspaceId: input.workspaceId,
      from: now,
      to: weekEnd,
      timezone: input.timezone,
    }),
    listReminders({ workspaceId: input.workspaceId, userId: input.userId }),
    listNotes({ workspaceId: input.workspaceId, limit: 5 }),
    getFinanceSummary({ workspaceId: input.workspaceId, ownerUserId: input.userId }),
    listNotifications({ userId: input.userId, unreadOnly: true }),
    db.activityEvent.findMany({
      where: { workspaceId: input.workspaceId },
      select: { id: true, action: true, entityType: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
  ]);

  const pendingReminders = reminders.filter(
    (r) => r.status === "PENDING" || r.status === "SNOOZED",
  );

  // Deterministic Daily Briefing — strictly sourced from authorized DB records
  const briefingItems: BriefingItem[] = [];
  for (const task of overdueTasks.slice(0, 3)) {
    briefingItems.push({
      id: `overdue-${task.id}`,
      kind: "urgent",
      label: `Overdue: ${task.title}`,
      sourceLabel: "Tasks",
      href: "/tasks",
    });
  }
  if (calendar.conflictCount > 0) {
    briefingItems.push({
      id: "cal-conflicts",
      kind: "urgent",
      label: `${calendar.conflictCount} overlapping calendar ${calendar.conflictCount === 1 ? "event" : "events"} in the next 7 days`,
      sourceLabel: "Schedule",
      href: "/schedule",
    });
  }
  const dueSoonReminders = pendingReminders.filter((r) => Date.parse(r.dueAt) <= now.getTime());
  for (const rem of dueSoonReminders.slice(0, 2)) {
    briefingItems.push({
      id: `rem-${rem.id}`,
      kind: "urgent",
      label: `Reminder due: ${rem.title}`,
      sourceLabel: "Reminders",
      href: "/schedule",
    });
  }

  for (const task of priorityTasks.slice(0, 2)) {
    if (overdueTasks.some((o) => o.id === task.id)) continue;
    briefingItems.push({
      id: `prio-${task.id}`,
      kind: "suggested",
      label: `Focus: ${task.title} (${task.priority})`,
      sourceLabel: "Tasks",
      href: "/tasks",
    });
  }
  const unloggedHabits = habitsResult.items.filter((h) => !h.todayStatus);
  if (unloggedHabits.length > 0) {
    briefingItems.push({
      id: "habits-unlogged",
      kind: "suggested",
      label: `${unloggedHabits.length} ${unloggedHabits.length === 1 ? "habit" : "habits"} open for today`,
      sourceLabel: "Habits",
      href: "/habits",
    });
  }

  return {
    generatedAt: now.toISOString(),
    todayLocal,
    timezone: input.timezone,
    deviceProfile: input.deviceProfile,
    layout,
    briefing: {
      rangeLabel: `${todayLocal} through ${weekEnd.toISOString().slice(0, 10)} (${input.timezone})`,
      items: briefingItems,
    },
    widgetsData: {
      agenda: calendar.occurrences.slice(0, 5),
      agendaConflictCount: calendar.conflictCount,
      priorityTasks: priorityTasks.map((t) => ({
        ...t,
        dueAt: t.dueAt ? t.dueAt.toISOString() : null,
      })),
      overdueTasks: overdueTasks.map((t) => ({
        ...t,
        dueAt: t.dueAt ? t.dueAt.toISOString() : null,
      })),
      goals: goals.slice(0, 5).map((g) => ({
        id: g.id,
        title: g.title,
        progress: g.progress,
      })),
      habits: habitsResult.items.slice(0, 6).map((h) => ({
        id: h.id,
        title: h.title,
        todayStatus: h.todayStatus,
        currentStreak: h.stats.currentStreak,
        unitLabel: h.stats.unitLabel,
      })),
      reminders: pendingReminders.slice(0, 5),
      notes: notes.map((n) => ({
        id: n.id,
        title: n.title,
        isPinned: n.isPinned,
        snippet: n.snippet,
        updatedAt: n.updatedAt,
      })),
      financeSnapshot: {
        month: financeSummary.month,
        currencySummaries: financeSummary.currencySummaries.slice(0, 3),
        budgetAlertCount: financeSummary.budgetAlerts.length,
      },
      upcomingBills: financeSummary.upcomingRenewals.slice(0, 5).map((r) => ({
        id: r.id,
        name: r.name,
        amount: r.amount,
        currency: r.currency,
        nextBillingDate: r.nextBillingDate,
        daysUntil: r.daysUntil,
      })),
      unreadCount: notifications.unreadCount,
      notifications: notifications.items.slice(0, 5),
      recentActivity: recentActivity.map((e) => ({
        id: e.id,
        action: e.action,
        entityType: e.entityType,
        createdAt: e.createdAt.toISOString(),
      })),
    },
  };
}
