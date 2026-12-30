import type { GoalProgressMode, MilestoneStatus, TaskStatus } from "@prisma/client";

export interface GoalProgressCalculationInput {
  progressMode: GoalProgressMode;
  manualProgress: number;
  targetValue: number | null;
  currentValue: number | null;
  unit?: string | null;
  milestones: Array<{ status: MilestoneStatus }>;
  tasks: Array<{ status: TaskStatus; archivedAt: Date | null }>;
}

export interface GoalProgressResult {
  percent: number;
  numerator: number;
  denominator: number;
  mode: GoalProgressMode;
  summary: string;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Deterministic, documented goal progress calculator.
 * - MANUAL: clamped 0–100 integer supplied by the user.
 * - NUMERIC: currentValue / targetValue (0% when target <= 0).
 * - MILESTONES: COMPLETED / non-SKIPPED milestones.
 * - TASKS: DONE / active non-CANCELLED tasks linked to this goal.
 */
export function calculateGoalProgress(input: GoalProgressCalculationInput): GoalProgressResult {
  switch (input.progressMode) {
    case "MANUAL": {
      const percent = clampPercent(input.manualProgress);
      return {
        percent,
        numerator: percent,
        denominator: 100,
        mode: "MANUAL",
        summary: `${percent}% (manual)`,
      };
    }
    case "NUMERIC": {
      const target = input.targetValue ?? 0;
      const current = input.currentValue ?? 0;
      const percent = target > 0 ? clampPercent((current / target) * 100) : 0;
      const unitSuffix = input.unit ? ` ${input.unit}` : "";
      return {
        percent,
        numerator: current,
        denominator: target,
        mode: "NUMERIC",
        summary: target > 0 ? `${current} / ${target}${unitSuffix}` : "Set a target value",
      };
    }
    case "MILESTONES": {
      const active = input.milestones.filter((m) => m.status !== "SKIPPED");
      const completed = active.filter((m) => m.status === "COMPLETED").length;
      const percent = active.length > 0 ? clampPercent((completed / active.length) * 100) : 0;
      return {
        percent,
        numerator: completed,
        denominator: active.length,
        mode: "MILESTONES",
        summary:
          active.length > 0
            ? `${completed} of ${active.length} milestones`
            : "Add milestones to track progress",
      };
    }
    case "TASKS": {
      const active = input.tasks.filter((t) => !t.archivedAt && t.status !== "CANCELLED");
      const done = active.filter((t) => t.status === "DONE").length;
      const percent = active.length > 0 ? clampPercent((done / active.length) * 100) : 0;
      return {
        percent,
        numerator: done,
        denominator: active.length,
        mode: "TASKS",
        summary:
          active.length > 0 ? `${done} of ${active.length} tasks` : "Link tasks to track progress",
      };
    }
  }
}
