"use client";

import * as React from "react";
import { Archive, Check, Coffee, Flame, Plus, Trash2 } from "lucide-react";
import { ProductivityNav } from "@/components/shared/productivity-nav";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/state-views";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export interface HabitListItem {
  id: string;
  title: string;
  description: string | null;
  frequencyType: "DAILY" | "WEEKDAYS" | "WEEKLY_COUNT";
  frequencyConfig: {
    daysOfWeek?: number[];
    targetPerWeek?: number;
  };
  startDate: string;
  endDate: string | null;
  reminderTime: string | null;
  archivedAt: string | null;
  todayStatus: "COMPLETED" | "SKIPPED" | null;
  stats: {
    currentStreak: number;
    longestStreak: number;
    completedInWindow: number;
    scheduledInWindow: number;
    skippedInWindow: number;
    consistencyPercent: number;
    unitLabel: "day" | "week";
    supportiveMessage: string;
  };
  heatmap: Array<{ localDate: string; status: "COMPLETED" | "SKIPPED" | "NONE" }>;
}

const WEEKDAY_LABELS = [
  { index: 1, short: "Mon" },
  { index: 2, short: "Tue" },
  { index: 3, short: "Wed" },
  { index: 4, short: "Thu" },
  { index: 5, short: "Fri" },
  { index: 6, short: "Sat" },
  { index: 0, short: "Sun" },
];

export function HabitsClient({
  workspaceId,
  timezone,
  todayLocalDate,
  initialHabits,
}: {
  workspaceId: string;
  timezone: string;
  todayLocalDate: string;
  initialHabits: HabitListItem[];
}) {
  const [habits, setHabits] = React.useState<HabitListItem[]>(initialHabits);
  const [error, setError] = React.useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [frequencyType, setFrequencyType] = React.useState<HabitListItem["frequencyType"]>("DAILY");
  const [daysOfWeek, setDaysOfWeek] = React.useState<number[]>([1, 2, 3, 4, 5]);
  const [targetPerWeek, setTargetPerWeek] = React.useState("3");
  const [startDate, setStartDate] = React.useState(todayLocalDate);
  const [reminderTime, setReminderTime] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<HabitListItem | null>(null);

  async function reloadHabits() {
    const response = await fetch(`/api/habits?workspaceId=${encodeURIComponent(workspaceId)}`);
    const json = await response.json();
    if (!response.ok) {
      setError(json?.error?.message ?? "Unable to load habits.");
      return;
    }
    setHabits(json.data.items as HabitListItem[]);
  }

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) {
      setError("Habit title is required.");
      return;
    }
    setIsSaving(true);
    setError(null);

    try {
      const response = await fetch("/api/habits", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          title: title.trim(),
          description: description.trim() || null,
          frequencyType,
          frequencyConfig:
            frequencyType === "WEEKDAYS"
              ? { daysOfWeek }
              : frequencyType === "WEEKLY_COUNT"
                ? { targetPerWeek: Number.parseInt(targetPerWeek, 10) || 3 }
                : {},
          startDate,
          reminderTime: reminderTime.trim() || null,
        }),
      });
      const json = await response.json();
      if (!response.ok) {
        setError(json?.error?.message ?? "Unable to create habit.");
        return;
      }
      setDialogOpen(false);
      setTitle("");
      setDescription("");
      await reloadHabits();
    } catch {
      setError("Network error while creating habit.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleLog(
    habitId: string,
    localDate: string,
    status: "COMPLETED" | "SKIPPED" | "CLEAR",
  ) {
    setError(null);
    const response = await fetch(
      `/api/habits/${habitId}/entries?workspaceId=${encodeURIComponent(workspaceId)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ localDate, status }),
      },
    );
    const json = await response.json();
    if (!response.ok) {
      setError(json?.error?.message ?? "Unable to update habit entry.");
      return;
    }
    setHabits((prev) => prev.map((h) => (h.id === habitId ? (json.data as HabitListItem) : h)));
  }

  async function handleArchive(habitId: string) {
    const response = await fetch(
      `/api/habits/${habitId}?workspaceId=${encodeURIComponent(workspaceId)}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ archived: true }),
      },
    );
    if (!response.ok) {
      setError("Unable to archive habit.");
      return;
    }
    await reloadHabits();
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    const response = await fetch(
      `/api/habits/${deleteTarget.id}?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: "DELETE" },
    );
    if (!response.ok) {
      setError("Unable to delete habit.");
      return;
    }
    setDeleteTarget(null);
    await reloadHabits();
  }

  function toggleWeekday(day: number) {
    setDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort(),
    );
  }

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Habits
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Build calm consistency with rest-day support. Today: {todayLocalDate} ({timezone}).
          </p>
        </div>
        <ProductivityNav />
      </div>

      <div className="flex items-center justify-end">
        <Button type="button" size="sm" onClick={() => setDialogOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New habit
        </Button>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-[#f6c4c4] bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger-hover)]"
        >
          {error}
        </div>
      ) : null}

      {habits.length === 0 ? (
        <EmptyState
          title="No habits tracked yet"
          description="Add a simple daily or weekly routine. Rest days protect your rhythm without penalty."
          actionLabel="Create habit"
          onAction={() => setDialogOpen(true)}
        />
      ) : (
        <div className="grid gap-4">
          {habits.map((habit) => (
            <Card key={habit.id}>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>{habit.title}</CardTitle>
                      <Badge variant="neutral">{habit.frequencyType.replace("_", " ")}</Badge>
                    </div>
                    {habit.description ? (
                      <CardDescription className="mt-1">{habit.description}</CardDescription>
                    ) : null}
                    <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                      {habit.stats.supportiveMessage}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={habit.todayStatus === "COMPLETED" ? "primary" : "secondary"}
                      onClick={() =>
                        handleLog(
                          habit.id,
                          todayLocalDate,
                          habit.todayStatus === "COMPLETED" ? "CLEAR" : "COMPLETED",
                        )
                      }
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      {habit.todayStatus === "COMPLETED" ? "Completed today" : "Mark done"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={habit.todayStatus === "SKIPPED" ? "secondary" : "ghost"}
                      onClick={() =>
                        handleLog(
                          habit.id,
                          todayLocalDate,
                          habit.todayStatus === "SKIPPED" ? "CLEAR" : "SKIPPED",
                        )
                      }
                    >
                      <Coffee className="h-4 w-4" aria-hidden="true" />
                      {habit.todayStatus === "SKIPPED" ? "Rest day set" : "Rest day"}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Archive ${habit.title}`}
                      onClick={() => handleArchive(habit.id)}
                    >
                      <Archive className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Delete ${habit.title}`}
                      onClick={() => setDeleteTarget(habit)}
                    >
                      <Trash2 className="h-4 w-4 text-[var(--danger)]" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="grid gap-4">
                <div className="flex flex-wrap gap-6 text-sm">
                  <div>
                    <p className="text-xs text-[var(--text-secondary)]">Current streak</p>
                    <p className="mt-0.5 flex items-center gap-1 font-semibold text-[var(--text-primary)] tabular-nums">
                      <Flame className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
                      {habit.stats.currentStreak} {habit.stats.unitLabel}
                      {habit.stats.currentStreak === 1 ? "" : "s"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[var(--text-secondary)]">Longest streak</p>
                    <p className="mt-0.5 font-semibold text-[var(--text-primary)] tabular-nums">
                      {habit.stats.longestStreak} {habit.stats.unitLabel}
                      {habit.stats.longestStreak === 1 ? "" : "s"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[var(--text-secondary)]">30-day consistency</p>
                    <p className="mt-0.5 font-semibold text-[var(--text-primary)] tabular-nums">
                      {habit.stats.consistencyPercent}% ({habit.stats.completedInWindow}/
                      {habit.stats.scheduledInWindow})
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[var(--text-secondary)]">Rest days</p>
                    <p className="mt-0.5 font-semibold text-[var(--text-primary)] tabular-nums">
                      {habit.stats.skippedInWindow}
                    </p>
                  </div>
                </div>

                {/* 12-week accessible heatmap */}
                <div>
                  <p className="mb-2 text-xs text-[var(--text-secondary)]">Last 12 weeks</p>
                  <div
                    role="grid"
                    aria-label={`${habit.title} 12-week activity heatmap`}
                    className="grid max-w-2xl grid-cols-12 gap-1 sm:grid-cols-[repeat(28,minmax(0,1fr))]"
                  >
                    {habit.heatmap.map((cell) => {
                      const colorClass =
                        cell.status === "COMPLETED"
                          ? "bg-[var(--success)]"
                          : cell.status === "SKIPPED"
                            ? "bg-[var(--warning)]/60"
                            : "bg-[var(--surface-muted)]";
                      const statusText =
                        cell.status === "COMPLETED"
                          ? "completed"
                          : cell.status === "SKIPPED"
                            ? "rest day"
                            : "no entry";
                      return (
                        <button
                          key={cell.localDate}
                          type="button"
                          title={`${cell.localDate}: ${statusText}`}
                          aria-label={`${cell.localDate}: ${statusText}. Click to toggle.`}
                          onClick={() =>
                            handleLog(
                              habit.id,
                              cell.localDate,
                              cell.status === "COMPLETED" ? "CLEAR" : "COMPLETED",
                            )
                          }
                          className={`h-3.5 w-full rounded-[3px] transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] ${colorClass}`}
                        />
                      );
                    })}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Create habit</DialogTitle>
            <DialogDescription>
              Streak rules exclude planned rest days so your rhythm stays sustainable.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="habit-title">Title</Label>
              <Input
                id="habit-title"
                required
                placeholder="e.g., Morning walk"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="habit-desc">Description</Label>
              <Textarea
                id="habit-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="habit-freq">Frequency</Label>
                <Select
                  value={frequencyType}
                  onValueChange={(v) => setFrequencyType(v as HabitListItem["frequencyType"])}
                >
                  <SelectTrigger id="habit-freq">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DAILY">Daily</SelectItem>
                    <SelectItem value="WEEKDAYS">Selected weekdays</SelectItem>
                    <SelectItem value="WEEKLY_COUNT">Weekly count</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="habit-start">Start date</Label>
                <Input
                  id="habit-start"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
            </div>

            {frequencyType === "WEEKDAYS" ? (
              <div className="grid gap-1.5">
                <Label>Days of week</Label>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAY_LABELS.map((d) => {
                    const active = daysOfWeek.includes(d.index);
                    return (
                      <Button
                        key={d.index}
                        type="button"
                        size="sm"
                        variant={active ? "primary" : "secondary"}
                        aria-pressed={active}
                        onClick={() => toggleWeekday(d.index)}
                      >
                        {d.short}
                      </Button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {frequencyType === "WEEKLY_COUNT" ? (
              <div className="grid gap-1.5">
                <Label htmlFor="habit-target-week">Target sessions per week (1–7)</Label>
                <Input
                  id="habit-target-week"
                  type="number"
                  min={1}
                  max={7}
                  value={targetPerWeek}
                  onChange={(e) => setTargetPerWeek(e.target.value)}
                />
              </div>
            ) : null}

            <div className="grid gap-1.5">
              <Label htmlFor="habit-reminder">Reminder time (optional, HH:mm)</Label>
              <Input
                id="habit-reminder"
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" isLoading={isSaving}>
                Create habit
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete habit?"
        description="This permanently removes the habit and its completion history."
        confirmLabel="Delete habit"
        destructive
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
