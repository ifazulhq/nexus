import type { Prisma } from "@prisma/client";
import { Queue } from "bullmq";
import { db } from "@/lib/db";
import { redactAgentPayload } from "@/domains/agent-execution/prompt-guard";
import { DEFAULT_JOB_OPTIONS, QUEUE_NAMES, sanitizeBullJobId, type QueueName } from "./constants";
import { parseRedisConnection } from "./redis";

export interface EnqueueJobInput {
  queueName: QueueName;
  jobName: string;
  idempotencyKey: string;
  data: Record<string, unknown>;
  workspaceId?: string | null;
  userId?: string | null;
  maxAttempts?: number;
  delayMs?: number;
}

export interface EnqueueJobResult {
  recordId: string;
  bullJobId: string | null;
  status: "QUEUED" | "REDIS_UNAVAILABLE" | "DUPLICATE";
  note: string;
}

/**
 * Idempotently records and enqueues a background job into Redis + BullMQ.
 * Returns an honest REDIS_UNAVAILABLE status when Redis is not reachable or configured.
 */
export async function enqueueBackgroundJob(input: EnqueueJobInput): Promise<EnqueueJobResult> {
  const maxAttempts = input.maxAttempts ?? DEFAULT_JOB_OPTIONS.attempts;
  const existing = await db.backgroundJobRecord.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
  });
  if (existing) {
    return {
      recordId: existing.id,
      bullJobId: existing.bullJobId,
      status: "DUPLICATE",
      note: `Job with idempotency key already recorded (${existing.status}).`,
    };
  }

  const sanitizedJobId = sanitizeBullJobId(input.idempotencyKey);
  const record = await db.backgroundJobRecord.create({
    data: {
      queueName: input.queueName,
      jobName: input.jobName,
      bullJobId: sanitizedJobId,
      idempotencyKey: input.idempotencyKey,
      workspaceId: input.workspaceId ?? null,
      userId: input.userId ?? null,
      status: "QUEUED",
      attempts: 0,
      maxAttempts,
      payloadSummary: redactAgentPayload(input.data) as Prisma.InputJsonValue,
    },
  });

  const redisCfg = parseRedisConnection();
  if (!redisCfg) {
    await db.backgroundJobRecord.update({
      where: { id: record.id },
      data: {
        status: "REDIS_UNAVAILABLE",
        lastError: "REDIS_URL is not configured.",
      },
    });
    return {
      recordId: record.id,
      bullJobId: null,
      status: "REDIS_UNAVAILABLE",
      note: "REDIS_URL is not configured. Job recorded without queueing.",
    };
  }

  const queue = new Queue(input.queueName, {
    connection: redisCfg.connection,
    defaultJobOptions: {
      ...DEFAULT_JOB_OPTIONS,
      attempts: maxAttempts,
    },
  });

  try {
    const job = await Promise.race([
      queue.add(
        input.jobName,
        { ...input.data, jobRecordId: record.id },
        {
          jobId: sanitizedJobId,
          ...(input.delayMs && input.delayMs > 0 ? { delay: input.delayMs } : {}),
        },
      ),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("REDIS_TIMEOUT")), 2_500),
      ),
    ]);

    const bullJobId = job.id ? String(job.id) : sanitizedJobId;
    await db.backgroundJobRecord.update({
      where: { id: record.id },
      data: { bullJobId, status: "QUEUED" },
    });

    return {
      recordId: record.id,
      bullJobId,
      status: "QUEUED",
      note: `Enqueued on ${input.queueName} (${bullJobId}).`,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Redis enqueue failed.";
    await db.backgroundJobRecord.update({
      where: { id: record.id },
      data: {
        status: "REDIS_UNAVAILABLE",
        lastError: message.slice(0, 300),
      },
    });
    return {
      recordId: record.id,
      bullJobId: null,
      status: "REDIS_UNAVAILABLE",
      note: "Redis unreachable; start docker compose up -d and the worker process.",
    };
  } finally {
    await queue.close().catch(() => undefined);
  }
}

export async function recordDeadLetterJob(input: {
  sourceQueue: string;
  jobName: string;
  bullJobId?: string | null;
  jobRecordId?: string | null;
  errorMessage: string;
  attempts: number;
  maxAttempts: number;
}) {
  if (input.jobRecordId) {
    const updated = await db.backgroundJobRecord
      .update({
        where: { id: input.jobRecordId },
        data: {
          status: "DEAD_LETTER",
          attempts: input.attempts,
          lastError: input.errorMessage.slice(0, 500),
          completedAt: new Date(),
        },
      })
      .catch(() => null);
    if (updated) return updated;
  }

  return db.backgroundJobRecord.create({
    data: {
      queueName: QUEUE_NAMES.DEAD_LETTER,
      jobName: `${input.sourceQueue}:${input.jobName}`,
      bullJobId: input.bullJobId ?? null,
      idempotencyKey: `dlq:${input.sourceQueue}:${input.bullJobId ?? Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
      status: "DEAD_LETTER",
      attempts: input.attempts,
      maxAttempts: input.maxAttempts,
      lastError: input.errorMessage.slice(0, 500),
      payloadSummary: { sourceQueue: input.sourceQueue, jobName: input.jobName },
      completedAt: new Date(),
    },
  });
}
