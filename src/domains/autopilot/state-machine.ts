import type { AutopilotRunStatus } from "@prisma/client";
import { AppError } from "@/lib/api/response";

const TRANSITIONS: Readonly<Record<AutopilotRunStatus, ReadonlyArray<AutopilotRunStatus>>> = {
  CREATED: ["PLANNING", "PLAN_READY", "CANCELLED"],
  PLANNING: ["PLAN_READY", "FAILED", "CANCELLED"],
  PLAN_READY: ["AWAITING_APPROVAL", "RUNNING", "PAUSED", "CANCELLED"],
  AWAITING_APPROVAL: ["RUNNING", "PAUSED", "FAILED", "CANCELLED"],
  RUNNING: ["AWAITING_APPROVAL", "PAUSED", "VERIFYING", "FAILED", "CANCELLED"],
  PAUSED: ["RUNNING", "AWAITING_APPROVAL", "CANCELLED"],
  VERIFYING: ["SUCCEEDED", "FAILED", "AWAITING_APPROVAL", "CANCELLED"],
  SUCCEEDED: [],
  FAILED: [],
  CANCELLED: [],
};

export const TERMINAL_AUTOPILOT_STATUSES: ReadonlySet<AutopilotRunStatus> = new Set([
  "SUCCEEDED",
  "FAILED",
  "CANCELLED",
]);

export function canTransitionAutopilotRun(
  from: AutopilotRunStatus,
  to: AutopilotRunStatus,
): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertAutopilotTransition(from: AutopilotRunStatus, to: AutopilotRunStatus): void {
  if (!canTransitionAutopilotRun(from, to)) {
    throw new AppError(
      "CONFLICT",
      `Invalid Autopilot state transition from ${from} to ${to}.`,
      409,
    );
  }
}
