"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bell,
  BookOpen,
  Calendar,
  Check,
  CheckSquare,
  Flame,
  Maximize2,
  Minimize2,
  Repeat,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Target,
  Wallet,
} from "lucide-react";
import { formatMoney } from "@/lib/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Switch } from "@/components/ui/switch";
import {
  WIDGET_CATALOG,
  type DashboardWidgetConfig,
  type DashboardWidgetId,
} from "@/domains/dashboard/widgets";
import type { BriefingItem } from "@/domains/dashboard/service";
import type { ExpandedCalendarOccurrence } from "@/domains/calendar/logic";

export interface DashboardSnapshotPayload {
  generatedAt: string;
  todayLocal: string;
  timezone: string;
  deviceProfile: "DESKTOP" | "TABLET" | "MOBILE";
  layout: DashboardWidgetConfig[];
  briefing: {
    rangeLabel: string;
    items: BriefingItem[];
  };
  widgetsData: {
    agenda: ExpandedCalendarOccurrence[];
    agendaConflictCount: number;
    priorityTasks: Array<{
      id: string;
      title: string;
      priority: string;
      status: string;
      dueAt: string | null;
    }>;
    overdueTasks: Array<{
      id: string;
      title: string;
      priority: string;
      dueAt: string | null;
    }>;
    goals: Array<{
      id: string;
      title: string;
      progress: { percent: number; summary: string };
    }>;
    habits: Array<{
      id: string;
      title: string;
      todayStatus: "COMPLETED" | "SKIPPED" | null;
      currentStreak: number;
      unitLabel: "day" | "week";
    }>;
    reminders: Array<{
      id: string;
      title: string;
      dueAt: string;
      status: string;
    }>;
    notes: Array<{
      id: string;
      title: string;
      isPinned: boolean;
      snippet: string;
      updatedAt: string;
    }>;
    financeSnapshot: {
      month: string;
      currencySummaries: Array<{
        currency: string;
        income: string;
        expense: string;
        transfer: string;
        net: string;
      }>;
      budgetAlertCount: number;
    };
    upcomingBills: Array<{
      id: string;
      name: string;
      amount: string;
      currency: string;
      nextBillingDate: string;
      daysUntil: number;
    }>;
    unreadCount: number;
    notifications: Array<{
      id: string;
      title: string;
      category: string;
      createdAt: string;
    }>;
    recentActivity: Array<{
      id: string;
      action: string;
      entityType: string;
      createdAt: string;
    }>;
  };
}

export function DashboardClient({
  workspaceId,
  displayName,
  onboardingDone,
  initialSnapshot,
}: {
  workspaceId: string;
  displayName: string;
  onboardingDone: boolean;
  initialSnapshot: DashboardSnapshotPayload;
}) {
  const [snapshot, setSnapshot] = React.useState(initialSnapshot);
  const [deviceProfile, setDeviceProfile] = React.useState<"DESKTOP" | "TABLET" | "MOBILE">(
    initialSnapshot.deviceProfile,
  );
  const [draftLayout, setDraftLayout] = React.useState<DashboardWidgetConfig[]>(
    initialSnapshot.layout,
  );
  const [customizeOpen, setCustomizeOpen] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function reloadSnapshot(profile: "DESKTOP" | "TABLET" | "MOBILE" = deviceProfile) {
    const params = new URLSearchParams({ workspaceId, deviceProfile: profile });
    const res = await fetch(`/api/dashboard?${params.toString()}`);
    const json = await res.json();
    if (!res.ok) {
      setError(json?.error?.message ?? "Unable to refresh dashboard.");
      return;
    }
    const next = json.data as DashboardSnapshotPayload;
    setSnapshot(next);
    setDraftLayout(next.layout);
  }

  async function handleSaveLayout() {
    setIsSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/dashboard/layout", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          deviceProfile,
          widgets: draftLayout,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Unable to save layout.");
        return;
      }
      setSnapshot((prev) => ({ ...prev, layout: json.data.widgets as DashboardWidgetConfig[] }));
      setDraftLayout(json.data.widgets as DashboardWidgetConfig[]);
      setCustomizeOpen(false);
      setFeedback(`Saved ${deviceProfile.toLowerCase()} dashboard layout.`);
    } catch {
      setError("Network error while saving layout.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleResetLayout() {
    setIsSaving(true);
    setError(null);
    try {
      const params = new URLSearchParams({ workspaceId, deviceProfile });
      const res = await fetch(`/api/dashboard/layout?${params.toString()}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Unable to reset layout.");
        return;
      }
      const nextLayout = json.data.widgets as DashboardWidgetConfig[];
      setSnapshot((prev) => ({ ...prev, layout: nextLayout }));
      setDraftLayout(nextLayout);
      setFeedback("Dashboard layout reset to default.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleCompleteTask(taskId: string) {
    const res = await fetch(
      `/api/tasks/${taskId}/complete?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: "POST" },
    );
    if (res.ok) {
      await reloadSnapshot();
    }
  }

  async function handleCheckHabit(habitId: string, currentlyCompleted: boolean) {
    const res = await fetch(
      `/api/habits/${habitId}/entries?workspaceId=${encodeURIComponent(workspaceId)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          localDate: snapshot.todayLocal,
          status: currentlyCompleted ? "CLEAR" : "COMPLETED",
        }),
      },
    );
    if (res.ok) {
      await reloadSnapshot();
    }
  }

  function moveDraftWidget(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= draftLayout.length) return;
    const copy = [...draftLayout];
    const [item] = copy.splice(index, 1);
    if (!item) return;
    copy.splice(target, 0, item);
    setDraftLayout(copy.map((w, idx) => ({ ...w, order: idx })));
  }

  function toggleDraftVisibility(id: DashboardWidgetId, visible: boolean) {
    setDraftLayout((prev) => prev.map((w) => (w.id === id ? { ...w, visible } : w)));
  }

  function toggleDraftSize(id: DashboardWidgetId) {
    setDraftLayout((prev) =>
      prev.map((w) => (w.id === id ? { ...w, size: w.size === "wide" ? "compact" : "wide" } : w)),
    );
  }

  function renderWidget(widget: DashboardWidgetConfig) {
    const spanClass = widget.size === "wide" ? "lg:col-span-2" : "";
    const data = snapshot.widgetsData;

    switch (widget.id) {
      case "greeting":
        return (
          <div
            key={widget.id}
            className={`flex flex-wrap items-start justify-between gap-4 ${spanClass}`}
          >
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
                Good day, {displayName}
              </h1>
              <p className="mt-1 text-sm text-[var(--text-secondary)] tabular-nums">
                {snapshot.todayLocal} · {snapshot.timezone} · Every widget reflects live workspace
                records.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setDraftLayout(snapshot.layout);
                setCustomizeOpen(true);
              }}
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              Customize dashboard
            </Button>
          </div>
        );

      case "daily_briefing":
        return (
          <Card key={widget.id} className={spanClass}>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Sparkles className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
                  Daily briefing
                </CardTitle>
                <Badge variant="neutral" className="tabular-nums">
                  {snapshot.briefing.rangeLabel}
                </Badge>
              </div>
              <CardDescription className="text-xs">
                Deterministic summary computed from your authorized tasks, events, reminders, and
                habits. No fabricated facts or AI guesses.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {snapshot.briefing.items.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">
                  No urgent items or open habits for today. Add tasks, events, or goals anytime.
                </p>
              ) : (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {snapshot.briefing.items.map((item) => (
                    <li key={item.id}>
                      <Link
                        href={item.href}
                        className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2.5 text-sm transition-colors hover:border-[var(--border-strong)]"
                      >
                        <span className="truncate font-medium text-[var(--text-primary)]">
                          {item.label}
                        </span>
                        <Badge variant={item.kind === "urgent" ? "warning" : "accent"}>
                          {item.kind === "urgent" ? "Urgent" : item.sourceLabel}
                        </Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        );

      case "agenda":
        return (
          <Card key={widget.id} className={spanClass}>
            <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Calendar className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
                Agenda (next 7 days)
              </CardTitle>
              <Link
                href="/schedule"
                className="text-xs font-medium text-[var(--accent-solid)] hover:underline"
              >
                Open schedule
              </Link>
            </CardHeader>
            <CardContent className="grid gap-2">
              {data.agendaConflictCount > 0 ? (
                <Badge variant="warning" className="w-fit">
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  {data.agendaConflictCount} overlapping event(s)
                </Badge>
              ) : null}
              {data.agenda.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  No upcoming events scheduled.
                </p>
              ) : (
                data.agenda.map((occ) => (
                  <div
                    key={occ.occurrenceKey}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {occ.title}
                    </span>
                    <span className="shrink-0 font-mono text-[var(--text-secondary)] tabular-nums">
                      {occ.startAt.slice(5, 16).replace("T", " ")}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        );

      case "priority_tasks":
        return (
          <Card key={widget.id} className={spanClass}>
            <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <CheckSquare className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
                Priority tasks
              </CardTitle>
              <Link
                href="/tasks"
                className="text-xs font-medium text-[var(--accent-solid)] hover:underline"
              >
                All tasks
              </Link>
            </CardHeader>
            <CardContent className="grid gap-2">
              {data.priorityTasks.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  No high or urgent tasks open.
                </p>
              ) : (
                data.priorityTasks.map((task) => (
                  <div
                    key={task.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {task.title}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={task.priority === "URGENT" ? "danger" : "warning"}>
                        {task.priority}
                      </Badge>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Complete ${task.title}`}
                        onClick={() => handleCompleteTask(task.id)}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        );

      case "overdue_tasks":
        return (
          <Card key={widget.id} className={spanClass}>
            <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <AlertTriangle className="h-4 w-4 text-[var(--warning)]" aria-hidden="true" />
                Overdue tasks ({data.overdueTasks.length})
              </CardTitle>
              <Link
                href="/tasks"
                className="text-xs font-medium text-[var(--accent-solid)] hover:underline"
              >
                Review
              </Link>
            </CardHeader>
            <CardContent className="grid gap-2">
              {data.overdueTasks.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">Nothing overdue right now.</p>
              ) : (
                data.overdueTasks.map((task) => (
                  <div
                    key={task.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {task.title}
                    </span>
                    <span className="font-mono text-[var(--warning-text)] tabular-nums">
                      {task.dueAt?.slice(0, 10)}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        );

      case "goal_progress":
        return (
          <Card key={widget.id} className={spanClass}>
            <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Target className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
                Goal progress
              </CardTitle>
              <Link
                href="/goals"
                className="text-xs font-medium text-[var(--accent-solid)] hover:underline"
              >
                View goals
              </Link>
            </CardHeader>
            <CardContent className="grid gap-3">
              {data.goals.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">No active goals yet.</p>
              ) : (
                data.goals.map((goal) => (
                  <div key={goal.id}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="truncate font-medium text-[var(--text-primary)]">
                        {goal.title}
                      </span>
                      <span className="font-semibold tabular-nums">{goal.progress.percent}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent-solid)]"
                        style={{ width: `${goal.progress.percent}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        );

      case "habit_tracker":
        return (
          <Card key={widget.id} className={spanClass}>
            <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Flame className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
                Habit tracker
              </CardTitle>
              <Link
                href="/habits"
                className="text-xs font-medium text-[var(--accent-solid)] hover:underline"
              >
                All habits
              </Link>
            </CardHeader>
            <CardContent className="grid gap-2">
              {data.habits.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">No habits tracked yet.</p>
              ) : (
                data.habits.map((habit) => {
                  const done = habit.todayStatus === "COMPLETED";
                  return (
                    <div
                      key={habit.id}
                      className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-medium text-[var(--text-primary)]">{habit.title}</p>
                        <p className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                          {habit.currentStreak} {habit.unitLabel} streak
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant={done ? "primary" : "secondary"}
                        onClick={() => handleCheckHabit(habit.id, done)}
                      >
                        {done ? "Done" : "Check in"}
                      </Button>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        );

      case "upcoming_reminders":
        return (
          <Card key={widget.id} className={spanClass}>
            <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Bell className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
                Upcoming reminders
              </CardTitle>
              <Link
                href="/schedule"
                className="text-xs font-medium text-[var(--accent-solid)] hover:underline"
              >
                Manage
              </Link>
            </CardHeader>
            <CardContent className="grid gap-2">
              {data.reminders.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">No pending reminders.</p>
              ) : (
                data.reminders.map((rem) => (
                  <div
                    key={rem.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {rem.title}
                    </span>
                    <span className="font-mono text-[var(--text-secondary)] tabular-nums">
                      {rem.dueAt.slice(5, 16).replace("T", " ")}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        );

      case "recent_notes":
        return (
          <Card key={widget.id} className={spanClass}>
            <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <BookOpen className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
                Recent notes
              </CardTitle>
              <Link
                href="/knowledge"
                className="text-xs font-medium text-[var(--accent-solid)] hover:underline"
              >
                Open knowledge
              </Link>
            </CardHeader>
            <CardContent className="grid gap-2">
              {data.notes.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">No notes created yet.</p>
              ) : (
                data.notes.map((note) => (
                  <Link
                    key={note.id}
                    href="/knowledge"
                    className="rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-xs transition-colors hover:bg-[var(--surface-subtle)]"
                  >
                    <p className="font-medium text-[var(--text-primary)]">{note.title}</p>
                    {note.snippet ? (
                      <p className="mt-0.5 line-clamp-1 text-[var(--text-secondary)]">
                        {note.snippet}
                      </p>
                    ) : null}
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        );

      case "finance_snapshot":
        return (
          <Card key={widget.id} className={spanClass}>
            <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Wallet className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
                Finance snapshot ({data.financeSnapshot.month})
              </CardTitle>
              <Link
                href="/finance"
                className="text-xs font-medium text-[var(--accent-solid)] hover:underline"
              >
                Open finance
              </Link>
            </CardHeader>
            <CardContent className="grid gap-2">
              {data.financeSnapshot.budgetAlertCount > 0 ? (
                <Badge variant="warning" className="w-fit">
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  {data.financeSnapshot.budgetAlertCount} budget alert(s)
                </Badge>
              ) : null}
              {data.financeSnapshot.currencySummaries.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  No recorded entries this month. Not bank-synced.
                </p>
              ) : (
                data.financeSnapshot.currencySummaries.map((cur) => (
                  <div
                    key={cur.currency}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-xs tabular-nums"
                  >
                    <span className="font-semibold text-[var(--text-primary)]">{cur.currency}</span>
                    <span className="text-[var(--success-text)]">
                      +{formatMoney(cur.income, cur.currency)}
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      −{formatMoney(cur.expense, cur.currency)}
                    </span>
                    <span className="font-mono font-semibold text-[var(--text-primary)]">
                      Net {formatMoney(cur.net, cur.currency)}
                    </span>
                  </div>
                ))
              )}
              <p className="text-[11px] text-[var(--text-tertiary)]">
                Recorded manual/imported entries only — not bank-synced.
              </p>
            </CardContent>
          </Card>
        );

      case "upcoming_bills":
        return (
          <Card key={widget.id} className={spanClass}>
            <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Repeat className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
                Upcoming bills (30 days)
              </CardTitle>
              <Link
                href="/finance"
                className="text-xs font-medium text-[var(--accent-solid)] hover:underline"
              >
                Subscriptions
              </Link>
            </CardHeader>
            <CardContent className="grid gap-2">
              {data.upcomingBills.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  No subscription renewals due in the next 30 days.
                </p>
              ) : (
                data.upcomingBills.map((bill) => (
                  <div
                    key={bill.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {bill.name}
                    </span>
                    <span className="shrink-0 font-mono text-[var(--text-secondary)] tabular-nums">
                      {formatMoney(bill.amount, bill.currency)} · {bill.nextBillingDate}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        );

      case "notifications":
        return (
          <Card key={widget.id} className={spanClass}>
            <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Bell className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
                Notifications ({data.unreadCount} unread)
              </CardTitle>
              <Link
                href="/notifications"
                className="text-xs font-medium text-[var(--accent-solid)] hover:underline"
              >
                Open inbox
              </Link>
            </CardHeader>
            <CardContent className="grid gap-2">
              {data.notifications.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">All caught up.</p>
              ) : (
                data.notifications.map((n) => (
                  <div
                    key={n.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {n.title}
                    </span>
                    <Badge variant="neutral">{n.category}</Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        );

      case "recent_activity":
        return (
          <Card key={widget.id} className={spanClass}>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Recent activity</CardTitle>
            </CardHeader>
            <CardContent>
              {data.recentActivity.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">No recent activity yet.</p>
              ) : (
                <ul className="divide-y divide-[var(--border)] text-xs">
                  {data.recentActivity.map((event) => (
                    <li key={event.id} className="flex items-center justify-between gap-2 py-2">
                      <span className="font-medium text-[var(--text-primary)]">{event.action}</span>
                      <span className="font-mono text-[var(--text-tertiary)] tabular-nums">
                        {event.createdAt.slice(5, 16).replace("T", " ")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        );

      case "quick_actions":
        return (
          <Card key={widget.id} className={`p-4 ${spanClass}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs font-medium text-[var(--text-secondary)]">
                Quick actions:
              </span>
              <Button asChild variant="secondary" size="sm">
                <Link href="/tasks">
                  <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" /> Tasks
                </Link>
              </Button>
              <Button asChild variant="secondary" size="sm">
                <Link href="/goals">
                  <Target className="h-3.5 w-3.5" aria-hidden="true" /> Goals
                </Link>
              </Button>
              <Button asChild variant="secondary" size="sm">
                <Link href="/habits">
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" /> Habits
                </Link>
              </Button>
              <Button asChild variant="secondary" size="sm">
                <Link href="/schedule">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" /> Schedule
                </Link>
              </Button>
              <Button asChild variant="secondary" size="sm">
                <Link href="/knowledge">
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" /> Knowledge
                </Link>
              </Button>
              <Button asChild variant="secondary" size="sm">
                <Link href="/finance">
                  <Wallet className="h-3.5 w-3.5" aria-hidden="true" /> Finance
                </Link>
              </Button>
              <Button asChild variant="secondary" size="sm">
                <Link href="/settings">
                  <Settings className="h-3.5 w-3.5" aria-hidden="true" /> Settings
                </Link>
              </Button>
            </div>
          </Card>
        );
    }
  }

  const visibleWidgets = [...snapshot.layout]
    .sort((a, b) => a.order - b.order)
    .filter((w) => w.visible);

  return (
    <div className="grid gap-5">
      {!onboardingDone ? (
        <Card className="border-[#c7d2fe] bg-[var(--accent-soft)]">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-4">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
                Finish setting up your workspace
              </CardTitle>
              <CardDescription className="mt-1 text-[var(--text-primary)]/80">
                Complete the 9-step onboarding to save your timezone, modules, and initial widgets.
              </CardDescription>
            </div>
            <Button asChild size="sm">
              <Link href="/onboarding">
                Continue onboarding
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
        </Card>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-[#f6c4c4] bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger-hover)]"
        >
          {error}
        </div>
      ) : null}
      {feedback ? (
        <div
          role="status"
          className="rounded-[var(--radius-md)] border border-[#b8efe2] bg-[var(--success-soft)] px-4 py-2 text-sm text-[var(--success-text)]"
        >
          {feedback}
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">{visibleWidgets.map(renderWidget)}</div>

      {/* Layout Customizer Drawer */}
      <Drawer open={customizeOpen} onOpenChange={setCustomizeOpen}>
        <DrawerContent>
          <DrawerTitle className="text-lg font-semibold">Customize dashboard</DrawerTitle>
          <DrawerDescription className="mt-1 text-sm text-[var(--text-secondary)]">
            Changes persist per user, workspace, and device profile.
          </DrawerDescription>

          <div className="mt-4 flex gap-1.5">
            {(["DESKTOP", "TABLET", "MOBILE"] as const).map((profile) => (
              <Button
                key={profile}
                type="button"
                size="sm"
                variant={deviceProfile === profile ? "primary" : "secondary"}
                onClick={() => {
                  setDeviceProfile(profile);
                  void reloadSnapshot(profile);
                }}
              >
                {profile.charAt(0) + profile.slice(1).toLowerCase()}
              </Button>
            ))}
          </div>

          <ul className="mt-4 grid flex-1 gap-2 overflow-y-auto pr-1">
            {draftLayout.map((widget, index) => {
              const meta = WIDGET_CATALOG[widget.id];
              return (
                <li
                  key={widget.id}
                  className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {meta.title}
                    </p>
                    <p className="truncate text-[11px] text-[var(--text-secondary)]">
                      {widget.size === "wide" ? "Full width" : "Half width"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Move ${meta.title} up`}
                      disabled={index === 0}
                      onClick={() => moveDraftWidget(index, -1)}
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Move ${meta.title} down`}
                      disabled={index === draftLayout.length - 1}
                      onClick={() => moveDraftWidget(index, 1)}
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Resize ${meta.title}`}
                      onClick={() => toggleDraftSize(widget.id)}
                    >
                      {widget.size === "wide" ? (
                        <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </Button>
                    <Switch
                      checked={widget.visible}
                      aria-label={`Show ${meta.title}`}
                      onCheckedChange={(checked) => toggleDraftVisibility(widget.id, checked)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-4">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isSaving}
              onClick={handleResetLayout}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset default
            </Button>
            <Button type="button" size="sm" isLoading={isSaving} onClick={handleSaveLayout}>
              Save layout
            </Button>
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
