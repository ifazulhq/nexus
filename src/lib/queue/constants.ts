export const QUEUE_NAMES = {
  REMINDERS: "nexus-reminders",
  RECURRENCE: "nexus-recurrence",
  DOCUMENTS: "nexus-documents",
  AI_TASKS: "nexus-ai-tasks",
  WORKFLOWS: "nexus-workflows",
  MAINTENANCE: "nexus-maintenance",
  DEAD_LETTER: "nexus-dead-letter",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export const ACTIVE_WORKER_QUEUES: ReadonlyArray<QueueName> = [
  QUEUE_NAMES.REMINDERS,
  QUEUE_NAMES.RECURRENCE,
  QUEUE_NAMES.DOCUMENTS,
  QUEUE_NAMES.AI_TASKS,
  QUEUE_NAMES.WORKFLOWS,
  QUEUE_NAMES.MAINTENANCE,
];

export const DEFAULT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential" as const, delay: 2_000 },
  removeOnComplete: { count: 200 },
  removeOnFail: { count: 500 },
};

export const WORKER_HEARTBEAT_KEY = "nexus:worker:heartbeat";
export const WORKER_HEARTBEAT_TTL_SECONDS = 45;
export const WORKER_HEARTBEAT_INTERVAL_MS = 15_000;
export const WORKER_POLL_INTERVAL_MS = 60_000;

export function sanitizeBullJobId(idempotencyKey: string): string {
  // BullMQ forbids ":" inside custom jobId in some versions
  return idempotencyKey.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 180);
}
