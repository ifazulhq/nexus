import type { AgentRunStatus } from "@prisma/client";
import { AppError } from "@/lib/api/response";

const ALLOWED_TRANSITIONS: Readonly<Record<AgentRunStatus, ReadonlyArray<AgentRunStatus>>> = {
  PLANNING: ["AWAITING_APPROVAL", "RUNNING", "PAUSED", "FAILED", "CANCELLED"],
  AWAITING_APPROVAL: ["RUNNING", "PAUSED", "FAILED", "CANCELLED"],
  RUNNING: ["AWAITING_APPROVAL", "PAUSED", "SUCCEEDED", "FAILED", "CANCELLED"],
  PAUSED: ["RUNNING", "AWAITING_APPROVAL", "FAILED", "CANCELLED"],
  SUCCEEDED: [],
  FAILED: [],
  CANCELLED: [],
};

export const TERMINAL_RUN_STATUSES: ReadonlySet<AgentRunStatus> = new Set([
  "SUCCEEDED",
  "FAILED",
  "CANCELLED",
]);

export function canTransitionRun(from: AgentRunStatus, to: AgentRunStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertValidRunTransition(from: AgentRunStatus, to: AgentRunStatus): void {
  if (!canTransitionRun(from, to)) {
    throw new AppError(
      "CONFLICT",
      `Invalid agent run state transition from ${from} to ${to}.`,
      409,
    );
  }
}

export function isTerminalRunStatus(status: AgentRunStatus): boolean {
  return TERMINAL_RUN_STATUSES.has(status);
}
