"use client";

import * as React from "react";
import { Archive, Check, Pause, Play, Plus, SkipForward, Trash2 } from "lucide-react";
import { ProductivityNav } from "@/components/shared/productivity-nav";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/state-views";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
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

export interface GoalMilestoneItem {
  id: string;
  goalId: string;
  title: string;
  description: string | null;
  dueAt: string | null;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "SKIPPED";
}

export interface GoalListItem {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  status: "NOT_STARTED" | "ACTIVE" | "PAUSED" | "COMPLETED" | "ARCHIVED";
  targetDate: string | null;
  progressMode: "MANUAL" | "MILESTONES" | "TASKS" | "NUMERIC";
  manualProgress: number;
  targetValue: number | null;
  currentValue: number | null;
  unit: string | null;
  progress: {
    percent: number;
    numerator: number;
    denominator: number;
    mode: string;
    summary: string;
  };
  milestones: GoalMilestoneItem[];
  tasks: Array<{ id: string; title: string; status: string; priority: string }>;
}

export function GoalsClient({
  workspaceId,
  initialGoals,
}: {
  workspaceId: string;
  initialGoals: GoalListItem[];
}) {
  const [goals, setGoals] = React.useState<GoalListItem[]>(initialGoals);
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
  const [error, setError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<GoalListItem | null>(null);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState("");
  const [targetDate, setTargetDate] = React.useState("");
  const [progressMode, setProgressMode] =
    React.useState<GoalListItem["progressMode"]>("MILESTONES");
  const [manualProgress, setManualProgress] = React.useState("0");
  const [targetValue, setTargetValue] = React.useState("");
  const [currentValue, setCurrentValue] = React.useState("");
  const [unit, setUnit] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);

  const [milestoneDrafts, setMilestoneDrafts] = React.useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = React.useState<GoalListItem | null>(null);

  async function reloadGoals() {
    setError(null);
    const response = await fetch(`/api/goals?workspaceId=${encodeURIComponent(workspaceId)}`);
    const json = await response.json();
    if (!response.ok) {
      setError(json?.error?.message ?? "Unable to load goals.");
      return;
    }
    setGoals(json.data as GoalListItem[]);
  }

  function openCreate() {
    setEditing(null);
    setTitle("");
    setDescription("");
    setCategory("");
    setTargetDate("");
    setProgressMode("MILESTONES");
    setManualProgress("0");
    setTargetValue("");
    setCurrentValue("");
    setUnit("");
    setError(null);
    setDialogOpen(true);
  }

  function openEdit(goal: GoalListItem) {
    setEditing(goal);
    setTitle(goal.title);
    setDescription(goal.description ?? "");
    setCategory(goal.category ?? "");
    setTargetDate(goal.targetDate ? goal.targetDate.slice(0, 10) : "");
    setProgressMode(goal.progressMode);
    setManualProgress(String(goal.manualProgress));
    setTargetValue(goal.targetValue !== null ? String(goal.targetValue) : "");
    setCurrentValue(goal.currentValue !== null ? String(goal.currentValue) : "");
    setUnit(goal.unit ?? "");
    setError(null);
    setDialogOpen(true);
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) {
      setError("Goal title is required.");
      return;
    }
    setIsSaving(true);
    setError(null);

    const payload = {
      ...(editing ? {} : { workspaceId }),
      title: title.trim(),
      description: description.trim() || null,
      category: category.trim() || null,
      targetDate: targetDate ? new Date(`${targetDate}T12:00:00.000Z`).toISOString() : null,
      progressMode,
      manualProgress: Number.parseInt(manualProgress, 10) || 0,
      targetValue: targetValue ? Number(targetValue) : null,
      currentValue: currentValue ? Number(currentValue) : null,
      unit: unit.trim() || null,
    };

    try {
      const url = editing
        ? `/api/goals/${editing.id}?workspaceId=${encodeURIComponent(workspaceId)}`
        : "/api/goals";
      const response = await fetch(url, {
        method: editing ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await response.json();
      if (!response.ok) {
        setError(json?.error?.message ?? "Unable to save goal.");
        return;
      }
      setDialogOpen(false);
      setFeedback(editing ? "Goal updated." : "Goal created.");
      await reloadGoals();
    } catch {
      setError("Network error while saving goal.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleStatusChange(goalId: string, status: GoalListItem["status"]) {
    setError(null);
    const response = await fetch(
      `/api/goals/${goalId}?workspaceId=${encodeURIComponent(workspaceId)}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      },
    );
    if (!response.ok) {
      setError("Unable to update goal status.");
      return;
    }
    await reloadGoals();
  }

  async function handleAddMilestone(goalId: string) {
    const msTitle = (milestoneDrafts[goalId] ?? "").trim();
    if (!msTitle) return;
    setError(null);
    const response = await fetch(
      `/api/goals/${goalId}/milestones?workspaceId=${encodeURIComponent(workspaceId)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: msTitle }),
      },
    );
    if (!response.ok) {
      setError("Unable to add milestone.");
      return;
    }
    setMilestoneDrafts((prev) => ({ ...prev, [goalId]: "" }));
    await reloadGoals();
  }

  async function handleMilestoneStatus(
    goalId: string,
    milestoneId: string,
    status: GoalMilestoneItem["status"],
  ) {
    const response = await fetch(
      `/api/goals/${goalId}/milestones/${milestoneId}?workspaceId=${encodeURIComponent(workspaceId)}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      },
    );
    if (!response.ok) {
      setError("Unable to update milestone.");
      return;
    }
    await reloadGoals();
  }

  async function handleDeleteMilestone(goalId: string, milestoneId: string) {
    const response = await fetch(
      `/api/goals/${goalId}/milestones/${milestoneId}?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: "DELETE" },
    );
    if (!response.ok) {
      setError("Unable to delete milestone.");
      return;
    }
    await reloadGoals();
  }

  async function handleConfirmDeleteGoal() {
    if (!deleteTarget) return;
    const response = await fetch(
      `/api/goals/${deleteTarget.id}?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: "DELETE" },
    );
    if (!response.ok) {
      setError("Unable to delete goal.");
      return;
    }
    setDeleteTarget(null);
    setFeedback("Goal deleted.");
    await reloadGoals();
  }

  const visibleGoals =
    statusFilter === "ALL" ? goals : goals.filter((g) => g.status === statusFilter);

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Goals & milestones
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Deterministic progress computed from milestones, linked tasks, numeric targets, or
            manual updates.
          </p>
        </div>
        <ProductivityNav />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {["ALL", "ACTIVE", "PAUSED", "COMPLETED", "ARCHIVED"].map((status) => (
            <Button
              key={status}
              type="button"
              size="sm"
              variant={statusFilter === status ? "primary" : "secondary"}
              onClick={() => setStatusFilter(status)}
            >
              {status === "ALL" ? "All" : status.charAt(0) + status.slice(1).toLowerCase()}
            </Button>
          ))}
        </div>
        <Button type="button" size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New goal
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
      {feedback ? (
        <div
          role="status"
          className="rounded-[var(--radius-md)] border border-[#b8efe2] bg-[var(--success-soft)] px-4 py-2 text-sm text-[var(--success-text)]"
        >
          {feedback}
        </div>
      ) : null}

      {visibleGoals.length === 0 ? (
        <EmptyState
          title="No goals yet"
          description="Create a goal with milestones, linked tasks, or a numeric target to track steady progress."
          actionLabel="Create goal"
          onAction={openCreate}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visibleGoals.map((goal) => (
            <Card key={goal.id} className="flex flex-col">
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <button
                      type="button"
                      onClick={() => openEdit(goal)}
                      className="text-left text-base font-semibold text-[var(--text-primary)] hover:text-[var(--accent-solid)]"
                    >
                      {goal.title}
                    </button>
                    {goal.description ? (
                      <CardDescription className="mt-1">{goal.description}</CardDescription>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Badge variant={goal.status === "COMPLETED" ? "success" : "accent"}>
                      {goal.status.replace("_", " ")}
                    </Badge>
                    {goal.category ? <Badge variant="neutral">{goal.category}</Badge> : null}
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="mt-3">
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="text-[var(--text-secondary)]">{goal.progress.summary}</span>
                    <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                      {goal.progress.percent}%
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={goal.progress.percent}
                    aria-label={`${goal.title} progress`}
                    className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]"
                  >
                    <div
                      className="h-full rounded-full bg-[var(--accent-solid)] transition-all duration-200"
                      style={{ width: `${goal.progress.percent}%` }}
                    />
                  </div>
                </div>
              </CardHeader>

              <CardContent className="grid gap-4">
                {/* Milestones */}
                <div>
                  <p className="mb-2 text-xs font-medium text-[var(--text-secondary)]">
                    Milestones ({goal.milestones.length})
                  </p>
                  {goal.milestones.length > 0 ? (
                    <ul className="mb-2 grid gap-1.5">
                      {goal.milestones.map((ms) => (
                        <li
                          key={ms.id}
                          className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1.5 text-xs"
                        >
                          <span
                            className={
                              ms.status === "COMPLETED"
                                ? "text-[var(--text-tertiary)] line-through"
                                : "text-[var(--text-primary)]"
                            }
                          >
                            {ms.title}
                          </span>
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Complete milestone ${ms.title}`}
                              onClick={() =>
                                handleMilestoneStatus(
                                  goal.id,
                                  ms.id,
                                  ms.status === "COMPLETED" ? "PENDING" : "COMPLETED",
                                )
                              }
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Skip milestone ${ms.title}`}
                              onClick={() =>
                                handleMilestoneStatus(
                                  goal.id,
                                  ms.id,
                                  ms.status === "SKIPPED" ? "PENDING" : "SKIPPED",
                                )
                              }
                            >
                              <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Delete milestone ${ms.title}`}
                              onClick={() => handleDeleteMilestone(goal.id, ms.id)}
                            >
                              <Trash2
                                className="h-3.5 w-3.5 text-[var(--danger)]"
                                aria-hidden="true"
                              />
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  <div className="flex items-center gap-2">
                    <Input
                      aria-label={`Add milestone to ${goal.title}`}
                      placeholder="Add a milestone…"
                      className="h-8 text-xs"
                      value={milestoneDrafts[goal.id] ?? ""}
                      onChange={(e) =>
                        setMilestoneDrafts((prev) => ({ ...prev, [goal.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleAddMilestone(goal.id);
                        }
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => handleAddMilestone(goal.id)}
                    >
                      Add
                    </Button>
                  </div>
                </div>

                {/* Linked tasks summary + controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                  <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                    {goal.tasks.length} linked {goal.tasks.length === 1 ? "task" : "tasks"}
                    {goal.targetDate ? ` · Due ${goal.targetDate.slice(0, 10)}` : ""}
                  </span>
                  <div className="flex items-center gap-1">
                    {goal.status === "PAUSED" || goal.status === "ARCHIVED" ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleStatusChange(goal.id, "ACTIVE")}
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        Resume
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleStatusChange(goal.id, "PAUSED")}
                      >
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        Pause
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Archive ${goal.title}`}
                      onClick={() => handleStatusChange(goal.id, "ARCHIVED")}
                    >
                      <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Delete ${goal.title}`}
                      onClick={() => setDeleteTarget(goal)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[var(--danger)]" aria-hidden="true" />
                    </Button>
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
            <DialogTitle>{editing ? "Edit goal" : "Create goal"}</DialogTitle>
            <DialogDescription>Choose how progress is calculated.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="goal-title">Title</Label>
              <Input
                id="goal-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="goal-desc">Description</Label>
              <Textarea
                id="goal-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="goal-category">Category</Label>
                <Input
                  id="goal-category"
                  placeholder="Career, Health, Study…"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="goal-target-date">Target date</Label>
                <Input
                  id="goal-target-date"
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="goal-mode">Progress mode</Label>
                <Select
                  value={progressMode}
                  onValueChange={(v) => setProgressMode(v as GoalListItem["progressMode"])}
                >
                  <SelectTrigger id="goal-mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MILESTONES">Milestones completed</SelectItem>
                    <SelectItem value="TASKS">Linked tasks completed</SelectItem>
                    <SelectItem value="NUMERIC">Numeric target</SelectItem>
                    <SelectItem value="MANUAL">Manual percentage</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {progressMode === "MANUAL" ? (
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="goal-manual">Manual progress (0–100)</Label>
                  <Input
                    id="goal-manual"
                    type="number"
                    min={0}
                    max={100}
                    value={manualProgress}
                    onChange={(e) => setManualProgress(e.target.value)}
                  />
                </div>
              ) : null}
              {progressMode === "NUMERIC" ? (
                <>
                  <div className="grid gap-1.5">
                    <Label htmlFor="goal-current">Current value</Label>
                    <Input
                      id="goal-current"
                      type="number"
                      min={0}
                      step="any"
                      value={currentValue}
                      onChange={(e) => setCurrentValue(e.target.value)}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="goal-target">Target value</Label>
                    <Input
                      id="goal-target"
                      type="number"
                      min={0.01}
                      step="any"
                      value={targetValue}
                      onChange={(e) => setTargetValue(e.target.value)}
                    />
                  </div>
                  <div className="grid gap-1.5 sm:col-span-2">
                    <Label htmlFor="goal-unit">Unit (optional)</Label>
                    <Input
                      id="goal-unit"
                      placeholder="books, hours, km…"
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                    />
                  </div>
                </>
              ) : null}
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" isLoading={isSaving}>
                {editing ? "Save changes" : "Create goal"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete goal?"
        description="This removes the goal and its milestones. Linked tasks remain intact."
        confirmLabel="Delete goal"
        destructive
        onConfirm={handleConfirmDeleteGoal}
      />
    </div>
  );
}
