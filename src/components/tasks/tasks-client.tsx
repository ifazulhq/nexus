"use client";

import * as React from "react";
import {
  Archive,
  Calendar as CalendarIcon,
  CalendarPlus,
  Copy,
  Kanban,
  List,
  Plus,
  Repeat,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { ProductivityNav } from "@/components/shared/productivity-nav";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/state-views";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import type { TaskView } from "@/domains/tasks/schemas";

export interface TaskTagItem {
  id: string;
  name: string;
  color: string | null;
}

export interface SubtaskItem {
  id: string;
  title: string;
  status: "INBOX" | "TODO" | "IN_PROGRESS" | "BLOCKED" | "DONE" | "CANCELLED";
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  dueAt: string | null;
  completedAt: string | null;
  sortOrder: number;
}

export interface TaskItem {
  id: string;
  workspaceId: string;
  title: string;
  description: string | null;
  status: "INBOX" | "TODO" | "IN_PROGRESS" | "BLOCKED" | "DONE" | "CANCELLED";
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  dueAt: string | null;
  timezone: string;
  recurrenceRule: string | null;
  goalId: string | null;
  goal: { id: string; title: string; status: string } | null;
  archivedAt: string | null;
  tags: TaskTagItem[];
  subtasks: SubtaskItem[];
}

export interface GoalOption {
  id: string;
  title: string;
}

const VIEW_OPTIONS: Array<{ id: TaskView; label: string }> = [
  { id: "all", label: "All active" },
  { id: "inbox", label: "Inbox" },
  { id: "today", label: "Today" },
  { id: "upcoming", label: "Upcoming" },
  { id: "overdue", label: "Overdue" },
  { id: "completed", label: "Completed" },
  { id: "by_goal", label: "By goal" },
  { id: "archived", label: "Archived" },
];

const BOARD_COLUMNS: Array<{ id: TaskItem["status"]; label: string }> = [
  { id: "INBOX", label: "Inbox" },
  { id: "TODO", label: "To do" },
  { id: "IN_PROGRESS", label: "In progress" },
  { id: "BLOCKED", label: "Blocked" },
  { id: "DONE", label: "Done" },
];

const PRIORITY_BADGE: Record<TaskItem["priority"], "neutral" | "accent" | "warning" | "danger"> = {
  LOW: "neutral",
  MEDIUM: "accent",
  HIGH: "warning",
  URGENT: "danger",
};

function toDateInputValue(iso: string | null): string {
  if (!iso) return "";
  return iso.slice(0, 10);
}

function fromDateInputToIso(value: string): string | null {
  if (!value.trim()) return null;
  return new Date(`${value}T12:00:00.000Z`).toISOString();
}

export function TasksClient({
  workspaceId,
  timezone,
  initialTasks,
  goals,
}: {
  workspaceId: string;
  timezone: string;
  initialTasks: TaskItem[];
  goals: GoalOption[];
}) {
  const [tasks, setTasks] = React.useState<TaskItem[]>(initialTasks);
  const [view, setView] = React.useState<TaskView>("all");
  const [layout, setLayout] = React.useState<"list" | "board">("list");
  const [search, setSearch] = React.useState("");
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [quickTitle, setQuickTitle] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<TaskItem | null>(null);
  const [formTitle, setFormTitle] = React.useState("");
  const [formDesc, setFormDesc] = React.useState("");
  const [formStatus, setFormStatus] = React.useState<TaskItem["status"]>("TODO");
  const [formPriority, setFormPriority] = React.useState<TaskItem["priority"]>("MEDIUM");
  const [formDueDate, setFormDueDate] = React.useState("");
  const [formRecurrence, setFormRecurrence] = React.useState("NONE");
  const [formGoalId, setFormGoalId] = React.useState("NONE");
  const [formTags, setFormTags] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);

  const [subtaskDrafts, setSubtaskDrafts] = React.useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = React.useState<TaskItem | null>(null);
  const [scheduleTarget, setScheduleTarget] = React.useState<TaskItem | null>(null);
  const [scheduleStart, setScheduleStart] = React.useState("");
  const [scheduleEnd, setScheduleEnd] = React.useState("");
  const [isScheduling, setIsScheduling] = React.useState(false);

  const reloadTasks = React.useCallback(
    async (nextView: TaskView = view, nextSearch: string = search) => {
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          workspaceId,
          view: nextView,
          timezone,
          limit: "100",
        });
        if (nextSearch.trim()) params.set("q", nextSearch.trim());
        const response = await fetch(`/api/tasks?${params.toString()}`);
        const json = await response.json();
        if (!response.ok) {
          setError(json?.error?.message ?? "Unable to load tasks.");
          return;
        }
        setTasks(json.data as TaskItem[]);
        setSelectedIds([]);
      } catch {
        setError("Network error while loading tasks.");
      } finally {
        setIsLoading(false);
      }
    },
    [search, timezone, view, workspaceId],
  );

  function openCreateDialog() {
    setEditing(null);
    setFormTitle("");
    setFormDesc("");
    setFormStatus(view === "inbox" ? "INBOX" : "TODO");
    setFormPriority("MEDIUM");
    setFormDueDate("");
    setFormRecurrence("NONE");
    setFormGoalId("NONE");
    setFormTags("");
    setError(null);
    setDialogOpen(true);
  }

  function openEditDialog(task: TaskItem) {
    setEditing(task);
    setFormTitle(task.title);
    setFormDesc(task.description ?? "");
    setFormStatus(task.status);
    setFormPriority(task.priority);
    setFormDueDate(toDateInputValue(task.dueAt));
    setFormRecurrence(task.recurrenceRule ?? "NONE");
    setFormGoalId(task.goalId ?? "NONE");
    setFormTags(task.tags.map((t) => t.name).join(", "));
    setError(null);
    setDialogOpen(true);
  }

  async function handleQuickAdd(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!quickTitle.trim()) return;
    setError(null);
    setFeedback(null);
    try {
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          title: quickTitle.trim(),
          status: view === "inbox" ? "INBOX" : "TODO",
          priority: "MEDIUM",
          timezone,
          ...(view === "today" ? { dueAt: new Date().toISOString() } : {}),
        }),
      });
      const json = await response.json();
      if (!response.ok) {
        setError(json?.error?.message ?? "Unable to create task.");
        return;
      }
      setQuickTitle("");
      setFeedback("Task created.");
      await reloadTasks();
    } catch {
      setError("Network error while creating task.");
    }
  }

  async function handleSaveDialog(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!formTitle.trim()) {
      setError("Task title is required.");
      return;
    }
    setIsSaving(true);
    setError(null);
    const parsedTags = formTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const payload = {
      ...(editing ? {} : { workspaceId }),
      title: formTitle.trim(),
      description: formDesc.trim() || null,
      status: formStatus,
      priority: formPriority,
      dueAt: fromDateInputToIso(formDueDate),
      timezone,
      recurrenceRule: formRecurrence === "NONE" ? null : formRecurrence,
      goalId: formGoalId === "NONE" ? null : formGoalId,
      tags: parsedTags,
    };

    try {
      const url = editing
        ? `/api/tasks/${editing.id}?workspaceId=${encodeURIComponent(workspaceId)}`
        : "/api/tasks";
      const response = await fetch(url, {
        method: editing ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await response.json();
      if (!response.ok) {
        setError(json?.error?.message ?? "Unable to save task.");
        return;
      }
      setDialogOpen(false);
      setFeedback(editing ? "Task updated." : "Task created.");
      await reloadTasks();
    } catch {
      setError("Network error while saving task.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleToggleComplete(taskId: string) {
    setError(null);
    try {
      const response = await fetch(
        `/api/tasks/${taskId}/complete?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: "POST" },
      );
      const json = await response.json();
      if (!response.ok) {
        setError(json?.error?.message ?? "Unable to update task status.");
        return;
      }
      if (json.data.nextOccurrenceTaskId) {
        setFeedback("Completed! Next recurring occurrence scheduled.");
      }
      await reloadTasks();
    } catch {
      setError("Network error while updating task.");
    }
  }

  async function handleDuplicate(taskId: string) {
    setError(null);
    try {
      const response = await fetch(
        `/api/tasks/${taskId}/duplicate?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: "POST" },
      );
      if (!response.ok) {
        const json = await response.json();
        setError(json?.error?.message ?? "Unable to duplicate task.");
        return;
      }
      setFeedback("Task duplicated.");
      await reloadTasks();
    } catch {
      setError("Network error while duplicating task.");
    }
  }

  async function handleMoveDue(taskId: string, daysOffset: number) {
    const target = new Date();
    target.setUTCDate(target.getUTCDate() + daysOffset);
    try {
      const response = await fetch(
        `/api/tasks/${taskId}?workspaceId=${encodeURIComponent(workspaceId)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ dueAt: target.toISOString() }),
        },
      );
      if (!response.ok) {
        setError("Unable to move due date.");
        return;
      }
      setFeedback(daysOffset === 0 ? "Moved to today." : `Moved +${daysOffset} day(s).`);
      await reloadTasks();
    } catch {
      setError("Network error while updating due date.");
    }
  }

  async function handleArchiveToggle(task: TaskItem) {
    try {
      const response = await fetch(
        `/api/tasks/${task.id}?workspaceId=${encodeURIComponent(workspaceId)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ archived: !task.archivedAt }),
        },
      );
      if (!response.ok) {
        setError("Unable to update archive state.");
        return;
      }
      setFeedback(task.archivedAt ? "Task restored." : "Task archived.");
      await reloadTasks();
    } catch {
      setError("Network error while updating archive state.");
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    try {
      const response = await fetch(
        `/api/tasks/${deleteTarget.id}?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        setError("Unable to delete task.");
        return;
      }
      setDeleteTarget(null);
      setFeedback("Task deleted.");
      await reloadTasks();
    } catch {
      setError("Network error while deleting task.");
    }
  }

  async function handleAddSubtask(parentTaskId: string) {
    const title = (subtaskDrafts[parentTaskId] ?? "").trim();
    if (!title) return;
    try {
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          title,
          parentTaskId,
          status: "TODO",
          priority: "MEDIUM",
          timezone,
        }),
      });
      if (!response.ok) {
        setError("Unable to add subtask.");
        return;
      }
      setSubtaskDrafts((prev) => ({ ...prev, [parentTaskId]: "" }));
      await reloadTasks();
    } catch {
      setError("Network error while adding subtask.");
    }
  }

  async function handleBulkAction(
    action: "set_status" | "set_due_date" | "archive" | "delete",
    extra?: { status?: TaskItem["status"]; dueAt?: string | null },
  ) {
    if (selectedIds.length === 0) return;
    try {
      const response = await fetch("/api/tasks/bulk", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          taskIds: selectedIds,
          action,
          ...extra,
        }),
      });
      if (!response.ok) {
        setError("Unable to apply bulk action.");
        return;
      }
      setFeedback(`Updated ${selectedIds.length} task(s).`);
      await reloadTasks();
    } catch {
      setError("Network error during bulk update.");
    }
  }

  function openScheduleDialog(task: TaskItem) {
    const start = new Date();
    start.setUTCMinutes(0, 0, 0);
    start.setUTCHours(start.getUTCHours() + 1);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    setScheduleTarget(task);
    setScheduleStart(start.toISOString().slice(0, 16));
    setScheduleEnd(end.toISOString().slice(0, 16));
    setError(null);
  }

  async function handleScheduleTask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!scheduleTarget) return;
    setIsScheduling(true);
    setError(null);
    try {
      const response = await fetch(`/api/tasks/${scheduleTarget.id}/schedule`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          startAt: new Date(`${scheduleStart}:00.000Z`).toISOString(),
          endAt: new Date(`${scheduleEnd}:00.000Z`).toISOString(),
          timezone,
          reminderMinutesBefore: 10,
        }),
      });
      const json = await response.json();
      if (!response.ok) {
        setError(json?.error?.message ?? "Unable to schedule time block.");
        return;
      }
      setScheduleTarget(null);
      setFeedback("Scheduled task as a focus block on your calendar.");
    } catch {
      setError("Network error while scheduling task.");
    } finally {
      setIsScheduling(false);
    }
  }

  function toggleSelection(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function renderTaskRow(task: TaskItem) {
    const isDone = task.status === "DONE";
    const selected = selectedIds.includes(task.id);
    return (
      <Card key={task.id} className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <Checkbox
              checked={selected}
              onCheckedChange={() => toggleSelection(task.id)}
              aria-label={`Select task ${task.title}`}
              className="mt-1"
            />
            <Checkbox
              checked={isDone}
              onCheckedChange={() => handleToggleComplete(task.id)}
              aria-label={isDone ? `Reopen ${task.title}` : `Complete ${task.title}`}
              className="mt-1 rounded-full"
            />
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => openEditDialog(task)}
                className={`text-left text-sm font-medium transition-colors hover:text-[var(--accent-solid)] ${
                  isDone ? "text-[var(--text-tertiary)] line-through" : "text-[var(--text-primary)]"
                }`}
              >
                {task.title}
              </button>
              {task.description ? (
                <p className="mt-0.5 line-clamp-2 text-xs text-[var(--text-secondary)]">
                  {task.description}
                </p>
              ) : null}
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Badge variant={PRIORITY_BADGE[task.priority]}>{task.priority}</Badge>
                <Badge variant="neutral">{task.status.replace("_", " ")}</Badge>
                {task.dueAt ? (
                  <Badge variant="neutral" className="tabular-nums">
                    <CalendarIcon className="h-3 w-3" aria-hidden="true" />
                    {toDateInputValue(task.dueAt)}
                  </Badge>
                ) : null}
                {task.recurrenceRule ? (
                  <Badge variant="ai">
                    <Repeat className="h-3 w-3" aria-hidden="true" />
                    {task.recurrenceRule}
                  </Badge>
                ) : null}
                {task.goal ? <Badge variant="accent">{task.goal.title}</Badge> : null}
                {task.tags.map((tag) => (
                  <Badge key={tag.id} variant="neutral">
                    #{tag.name}
                  </Badge>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => handleMoveDue(task.id, 0)}
              title="Move due date to today"
            >
              Today
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Schedule ${task.title}`}
              title="Convert to calendar block"
              onClick={() => openScheduleDialog(task)}
            >
              <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Duplicate ${task.title}`}
              onClick={() => handleDuplicate(task.id)}
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={task.archivedAt ? `Restore ${task.title}` : `Archive ${task.title}`}
              onClick={() => handleArchiveToggle(task)}
            >
              {task.archivedAt ? (
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Delete ${task.title}`}
              onClick={() => setDeleteTarget(task)}
            >
              <Trash2 className="h-3.5 w-3.5 text-[var(--danger)]" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {/* Subtasks */}
        <div className="mt-3 ml-10 border-t border-[var(--border)] pt-3">
          {task.subtasks.length > 0 ? (
            <ul className="mb-2 grid gap-1.5">
              {task.subtasks.map((sub) => (
                <li key={sub.id} className="flex items-center gap-2 text-xs">
                  <Checkbox
                    checked={sub.status === "DONE"}
                    onCheckedChange={() => handleToggleComplete(sub.id)}
                    aria-label={`Complete subtask ${sub.title}`}
                  />
                  <span
                    className={
                      sub.status === "DONE"
                        ? "text-[var(--text-tertiary)] line-through"
                        : "text-[var(--text-primary)]"
                    }
                  >
                    {sub.title}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex max-w-md items-center gap-2">
            <Input
              aria-label={`Add subtask to ${task.title}`}
              placeholder="Add a subtask…"
              className="h-8 text-xs"
              value={subtaskDrafts[task.id] ?? ""}
              onChange={(e) => setSubtaskDrafts((prev) => ({ ...prev, [task.id]: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleAddSubtask(task.id);
                }
              }}
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => handleAddSubtask(task.id)}
            >
              Add
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Goals & tasks
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Organize commitments, subtasks, and DST-safe recurring tasks ({timezone}).
          </p>
        </div>
        <ProductivityNav />
      </div>

      {/* View Switcher & Quick Add */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {VIEW_OPTIONS.map((opt) => (
            <Button
              key={opt.id}
              type="button"
              size="sm"
              variant={view === opt.id ? "primary" : "secondary"}
              onClick={() => {
                setView(opt.id);
                void reloadTasks(opt.id, search);
              }}
            >
              {opt.label}
            </Button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant={layout === "list" ? "secondary" : "ghost"}
            size="icon-sm"
            aria-label="List view"
            aria-pressed={layout === "list"}
            onClick={() => setLayout("list")}
          >
            <List className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant={layout === "board" ? "secondary" : "ghost"}
            size="icon-sm"
            aria-label="Board view"
            aria-pressed={layout === "board"}
            onClick={() => setLayout("board")}
          >
            <Kanban className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button type="button" size="sm" onClick={openCreateDialog}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New task
          </Button>
        </div>
      </div>

      <Card className="p-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <form onSubmit={handleQuickAdd} className="flex flex-1 gap-2">
            <Input
              aria-label="Quick add task"
              placeholder="Quick add a task title…"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
            />
            <Button type="submit" size="sm">
              Add task
            </Button>
          </form>
          <Input
            aria-label="Filter tasks"
            placeholder="Filter by keyword…"
            className="sm:w-56"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void reloadTasks(view, search);
              }
            }}
          />
        </div>
      </Card>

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

      {selectedIds.length > 0 ? (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-[#c7d2fe] bg-[var(--accent-soft)] px-4 py-2.5">
          <span className="text-sm font-medium text-[var(--text-primary)] tabular-nums">
            {selectedIds.length} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => handleBulkAction("set_status", { status: "DONE" })}
            >
              Mark done
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => handleBulkAction("set_due_date", { dueAt: new Date().toISOString() })}
            >
              Move to today
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => handleBulkAction("archive")}
            >
              Archive
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => handleBulkAction("delete")}
            >
              Delete
            </Button>
          </div>
        </Card>
      ) : null}

      {isLoading ? (
        <p className="text-sm text-[var(--text-secondary)]">Loading tasks…</p>
      ) : tasks.length === 0 ? (
        <EmptyState
          title="No tasks in this view"
          description="Add a task above or switch filters to see other items."
          actionLabel="Create task"
          onAction={openCreateDialog}
        />
      ) : layout === "list" ? (
        <div className="grid gap-3">{tasks.map(renderTaskRow)}</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {BOARD_COLUMNS.map((col) => {
            const colTasks = tasks.filter((t) => t.status === col.id);
            return (
              <Card key={col.id} className="bg-[var(--surface-subtle)] p-3">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-[var(--text-secondary)]">
                    {col.label}
                  </h2>
                  <Badge variant="neutral" className="tabular-nums">
                    {colTasks.length}
                  </Badge>
                </div>
                <div className="grid gap-2">
                  {colTasks.length === 0 ? (
                    <p className="text-xs text-[var(--text-tertiary)]">Empty</p>
                  ) : (
                    colTasks.map((task) => (
                      <Card key={task.id} className="p-3">
                        <button
                          type="button"
                          onClick={() => openEditDialog(task)}
                          className="text-left text-sm font-medium text-[var(--text-primary)] hover:text-[var(--accent-solid)]"
                        >
                          {task.title}
                        </button>
                        <div className="mt-2 flex flex-wrap gap-1">
                          <Badge variant={PRIORITY_BADGE[task.priority]}>{task.priority}</Badge>
                          {task.dueAt ? (
                            <Badge variant="neutral" className="tabular-nums">
                              {toDateInputValue(task.dueAt)}
                            </Badge>
                          ) : null}
                        </div>
                        <CardContent className="mt-2 p-0">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs"
                            onClick={() => handleToggleComplete(task.id)}
                          >
                            {task.status === "DONE" ? "Reopen" : "Complete"}
                          </Button>
                        </CardContent>
                      </Card>
                    ))
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit task" : "Create task"}</DialogTitle>
            <DialogDescription>
              All fields persist directly to your authorized workspace.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveDialog} className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="task-title">Title</Label>
              <Input
                id="task-title"
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="task-desc">Description</Label>
              <Textarea
                id="task-desc"
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="task-status">Status</Label>
                <Select
                  value={formStatus}
                  onValueChange={(v) => setFormStatus(v as TaskItem["status"])}
                >
                  <SelectTrigger id="task-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INBOX">Inbox</SelectItem>
                    <SelectItem value="TODO">To do</SelectItem>
                    <SelectItem value="IN_PROGRESS">In progress</SelectItem>
                    <SelectItem value="BLOCKED">Blocked</SelectItem>
                    <SelectItem value="DONE">Done</SelectItem>
                    <SelectItem value="CANCELLED">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="task-priority">Priority</Label>
                <Select
                  value={formPriority}
                  onValueChange={(v) => setFormPriority(v as TaskItem["priority"])}
                >
                  <SelectTrigger id="task-priority">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="LOW">Low</SelectItem>
                    <SelectItem value="MEDIUM">Medium</SelectItem>
                    <SelectItem value="HIGH">High</SelectItem>
                    <SelectItem value="URGENT">Urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="task-due">Due date</Label>
                <Input
                  id="task-due"
                  type="date"
                  value={formDueDate}
                  onChange={(e) => setFormDueDate(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="task-recur">Recurrence</Label>
                <Select value={formRecurrence} onValueChange={setFormRecurrence}>
                  <SelectTrigger id="task-recur">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">None</SelectItem>
                    <SelectItem value="DAILY">Daily</SelectItem>
                    <SelectItem value="WEEKLY">Weekly</SelectItem>
                    <SelectItem value="MONTHLY">Monthly</SelectItem>
                    <SelectItem value="YEARLY">Yearly</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="task-goal">Linked goal</Label>
                <Select value={formGoalId} onValueChange={setFormGoalId}>
                  <SelectTrigger id="task-goal">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">No goal</SelectItem>
                    {goals.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="task-tags">Tags (comma-separated)</Label>
                <Input
                  id="task-tags"
                  placeholder="focus, work"
                  value={formTags}
                  onChange={(e) => setFormTags(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" isLoading={isSaving}>
                {editing ? "Save changes" : "Create task"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(scheduleTarget)}
        onOpenChange={(open) => !open && setScheduleTarget(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Schedule focus block</DialogTitle>
            <DialogDescription>
              Create a linked calendar block for &ldquo;{scheduleTarget?.title}&rdquo; with a
              10-minute reminder.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleScheduleTask} className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="sched-start">Start (UTC)</Label>
              <Input
                id="sched-start"
                type="datetime-local"
                required
                value={scheduleStart}
                onChange={(e) => setScheduleStart(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sched-end">End (UTC)</Label>
              <Input
                id="sched-end"
                type="datetime-local"
                required
                value={scheduleEnd}
                onChange={(e) => setScheduleEnd(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setScheduleTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" isLoading={isScheduling}>
                Add to schedule
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete task?"
        description="This permanently removes the task and its subtasks."
        confirmLabel="Delete task"
        destructive
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
