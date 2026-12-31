import { workflowConditionConfigSchema } from "./schemas";

export interface ConditionEvaluationFacts {
  openTaskCount: number;
  overdueTaskCount: number;
  utcDayOfWeek: number; // 0 = Sun ... 6 = Sat
}

export interface ConditionEvaluationResult {
  passed: boolean;
  reason: string;
}

/**
 * Pure declarative workflow condition evaluator (zero eval / arbitrary code execution).
 */
export function evaluateWorkflowCondition(
  rawConfig: unknown,
  facts: ConditionEvaluationFacts,
): ConditionEvaluationResult {
  const parsed = workflowConditionConfigSchema.safeParse(rawConfig ?? {});
  if (!parsed.success) {
    return { passed: false, reason: "Invalid condition configuration." };
  }
  const cfg = parsed.data;

  switch (cfg.operator) {
    case "always":
      return { passed: true, reason: "Always condition matched." };
    case "has_overdue_tasks":
      return facts.overdueTaskCount > 0
        ? { passed: true, reason: `Matched: ${facts.overdueTaskCount} overdue task(s).` }
        : { passed: false, reason: "Skipped: no overdue tasks found." };
    case "open_tasks_gt": {
      const threshold = cfg.threshold ?? 0;
      return facts.openTaskCount > threshold
        ? {
            passed: true,
            reason: `Matched: ${facts.openTaskCount} open tasks > ${threshold}.`,
          }
        : {
            passed: false,
            reason: `Skipped: ${facts.openTaskCount} open tasks <= ${threshold}.`,
          };
    }
    case "day_of_week_in": {
      const allowed = cfg.days ?? [1, 2, 3, 4, 5];
      return allowed.includes(facts.utcDayOfWeek)
        ? { passed: true, reason: `Matched UTC day ${facts.utcDayOfWeek}.` }
        : { passed: false, reason: `Skipped: UTC day ${facts.utcDayOfWeek} not in allowed list.` };
    }
  }
}
