import { z } from "zod";

export const deviceProfileSchema = z.enum(["DESKTOP", "TABLET", "MOBILE"]);

export const WIDGET_IDS = [
  "greeting",
  "daily_briefing",
  "agenda",
  "priority_tasks",
  "overdue_tasks",
  "goal_progress",
  "habit_tracker",
  "upcoming_reminders",
  "recent_notes",
  "finance_snapshot",
  "upcoming_bills",
  "notifications",
  "recent_activity",
  "quick_actions",
] as const;

export type DashboardWidgetId = (typeof WIDGET_IDS)[number];

export const widgetConfigSchema = z.object({
  id: z.enum(WIDGET_IDS),
  visible: z.boolean(),
  size: z.enum(["compact", "wide"]),
  order: z.number().int().min(0).max(100),
});

export const saveDashboardLayoutSchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  deviceProfile: deviceProfileSchema.default("DESKTOP"),
  widgets: z.array(widgetConfigSchema).min(1).max(WIDGET_IDS.length),
});

export type DashboardWidgetConfig = z.infer<typeof widgetConfigSchema>;

export const WIDGET_CATALOG: Record<
  DashboardWidgetId,
  { title: string; description: string; defaultSize: "compact" | "wide" }
> = {
  greeting: {
    title: "Greeting & date",
    description: "Current date and timezone context.",
    defaultSize: "wide",
  },
  daily_briefing: {
    title: "Daily briefing",
    description: "Deterministic summary of urgent and suggested items with source links.",
    defaultSize: "wide",
  },
  agenda: {
    title: "Agenda & next event",
    description: "Upcoming events within the next 7 days and conflict notices.",
    defaultSize: "compact",
  },
  priority_tasks: {
    title: "Priority tasks",
    description: "High and urgent open tasks ready to complete.",
    defaultSize: "compact",
  },
  overdue_tasks: {
    title: "Overdue tasks",
    description: "Open tasks past their due date.",
    defaultSize: "compact",
  },
  goal_progress: {
    title: "Goal progress",
    description: "Active goals with deterministic milestone/task/target progress.",
    defaultSize: "compact",
  },
  habit_tracker: {
    title: "Habit tracker",
    description: "Quick check-in for active routines today.",
    defaultSize: "compact",
  },
  upcoming_reminders: {
    title: "Upcoming reminders",
    description: "Pending and snoozed reminders.",
    defaultSize: "compact",
  },
  recent_notes: {
    title: "Recent notes",
    description: "Pinned and recently updated notes.",
    defaultSize: "compact",
  },
  finance_snapshot: {
    title: "Finance snapshot",
    description: "Recorded monthly income, expenses, net totals, and budget alerts.",
    defaultSize: "compact",
  },
  upcoming_bills: {
    title: "Upcoming bills",
    description: "Subscriptions renewing within the next 30 days.",
    defaultSize: "compact",
  },
  notifications: {
    title: "Notifications",
    description: "Unread in-app notification highlights.",
    defaultSize: "compact",
  },
  recent_activity: {
    title: "Recent activity",
    description: "Workspace audit and activity feed.",
    defaultSize: "compact",
  },
  quick_actions: {
    title: "Quick actions",
    description: "Direct shortcuts to active NEXUS modules.",
    defaultSize: "wide",
  },
};

export function buildDefaultDashboardLayout(preferredIds?: string[]): DashboardWidgetConfig[] {
  const preferredSet = preferredIds && preferredIds.length > 0 ? new Set(preferredIds) : null;

  return WIDGET_IDS.map((id, index) => ({
    id,
    visible:
      id === "greeting" || id === "daily_briefing" || id === "quick_actions"
        ? true
        : preferredSet
          ? preferredSet.has(id)
          : true,
    size: WIDGET_CATALOG[id].defaultSize,
    order: index,
  }));
}

export function normalizeDashboardLayout(raw: unknown): DashboardWidgetConfig[] {
  const parsed = z.array(widgetConfigSchema).safeParse(raw);
  if (!parsed.success) {
    return buildDefaultDashboardLayout();
  }

  const seen = new Set<DashboardWidgetId>();
  const normalized: DashboardWidgetConfig[] = [];

  for (const item of [...parsed.data].sort((a, b) => a.order - b.order)) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    normalized.push({ ...item, order: normalized.length });
  }

  // Ensure newly added catalog widgets are appended cleanly (hidden by default? no, visible false)
  for (const id of WIDGET_IDS) {
    if (!seen.has(id)) {
      normalized.push({
        id,
        visible: false,
        size: WIDGET_CATALOG[id].defaultSize,
        order: normalized.length,
      });
    }
  }

  return normalized;
}
