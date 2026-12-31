import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Worker, type Job } from "bullmq";
import Redis from "ioredis";
import { db } from "@/lib/db";
import { logger } from "@/lib/logging";
import {
  ACTIVE_WORKER_QUEUES,
  QUEUE_NAMES,
  WORKER_HEARTBEAT_INTERVAL_MS,
  WORKER_HEARTBEAT_KEY,
  WORKER_HEARTBEAT_TTL_SECONDS,
  WORKER_POLL_INTERVAL_MS,
} from "@/lib/queue/constants";
import { parseRedisConnection } from "@/lib/queue/redis";
import { enqueueBackgroundJob, recordDeadLetterJob } from "@/lib/queue/producer";
import { executeBackgroundJob } from "@/lib/queue/handlers";
import { computeNextCronRun } from "@/domains/workflows/cron";
import { triggerWorkflowRun } from "@/domains/workflows/service";

// Load local .env automatically on Node 22+ without extra dotenv dependency
if (existsSync(".env") && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(".env");
}

const workerId = `nexus-worker-${randomUUID().slice(0, 8)}`;

async function pollScheduledWork() {
  const now = new Date();
  const minuteBucket = now.toISOString().slice(0, 16);
  const hourBucket = now.toISOString().slice(0, 13);

  await enqueueBackgroundJob({
    queueName: QUEUE_NAMES.REMINDERS,
    jobName: "dispatch-due-reminders",
    idempotencyKey: `sched-reminders:${minuteBucket}`,
    data: {},
  });

  await enqueueBackgroundJob({
    queueName: QUEUE_NAMES.MAINTENANCE,
    jobName: "cleanup-retention",
    idempotencyKey: `sched-cleanup:${hourBucket}`,
    data: {},
  });

  const dueWorkflows = await db.workflow.findMany({
    where: {
      enabled: true,
      nextRunAt: { lte: now },
    },
    include: { triggers: true },
    take: 25,
  });

  for (const wf of dueWorkflows) {
    const slot = (wf.nextRunAt ?? now).toISOString().slice(0, 16);
    await triggerWorkflowRun({
      workspaceId: wf.workspaceId,
      userId: wf.ownerUserId,
      workflowId: wf.id,
      triggerType: "SCHEDULED",
      idempotencyKey: `wfsched:${wf.id}:${slot}`,
      executeInline: false,
    }).catch((err) => {
      logger.error("Failed to dispatch scheduled workflow", {
        workflowId: wf.id,
        error: err,
      });
    });

    let earliest: Date | null = null;
    for (const trig of wf.triggers) {
      if (trig.triggerType === "SCHEDULED" && trig.cronExpression) {
        const next = computeNextCronRun(trig.cronExpression, now, trig.timezone);
        if (next && (!earliest || next < earliest)) earliest = next;
      }
    }
    await db.workflow.update({
      where: { id: wf.id },
      data: { nextRunAt: earliest },
    });
  }
}

async function main() {
  const redisCfg = parseRedisConnection();
  if (!redisCfg) {
    logger.warn("NEXUS worker exiting: REDIS_URL is not configured.");
    process.exit(0);
  }

  const heartbeatClient = new Redis(redisCfg.connection as Record<string, unknown>);
  heartbeatClient.on("error", () => undefined);

  const writeHeartbeat = async () => {
    await heartbeatClient
      .set(
        WORKER_HEARTBEAT_KEY,
        JSON.stringify({ workerId, timestamp: new Date().toISOString() }),
        "EX",
        WORKER_HEARTBEAT_TTL_SECONDS,
      )
      .catch(() => undefined);
  };

  await writeHeartbeat();
  const heartbeatTimer = setInterval(() => void writeHeartbeat(), WORKER_HEARTBEAT_INTERVAL_MS);

  const workers: Worker[] = ACTIVE_WORKER_QUEUES.map((queueName) => {
    const w = new Worker(
      queueName,
      async (job: Job) => {
        const data = (job.data ?? {}) as Record<string, unknown>;
        const jobRecordId = typeof data.jobRecordId === "string" ? data.jobRecordId : undefined;
        return executeBackgroundJob({
          jobName: job.name,
          data,
          attemptsMade: job.attemptsMade + 1,
          jobRecordId,
        });
      },
      {
        connection: redisCfg.connection,
        concurrency: queueName === QUEUE_NAMES.WORKFLOWS ? 2 : 4,
      },
    );

    w.on("failed", async (job, err) => {
      if (!job) return;
      const maxAttempts = job.opts.attempts ?? 1;
      const data = (job.data ?? {}) as Record<string, unknown>;
      const jobRecordId = typeof data.jobRecordId === "string" ? data.jobRecordId : null;
      if (job.attemptsMade >= maxAttempts) {
        await recordDeadLetterJob({
          sourceQueue: queueName,
          jobName: job.name,
          bullJobId: job.id ? String(job.id) : null,
          jobRecordId,
          errorMessage: err?.message ?? "Job exhausted retry attempts.",
          attempts: job.attemptsMade,
          maxAttempts,
        }).catch(() => undefined);
      }
      logger.error("Worker job failed", {
        queueName,
        jobName: job.name,
        attemptsMade: job.attemptsMade,
        maxAttempts,
        error: err,
      });
    });

    return w;
  });

  logger.info("NEXUS background worker started", {
    workerId,
    queues: ACTIVE_WORKER_QUEUES,
  });

  void pollScheduledWork().catch((err) =>
    logger.error("Initial scheduler poll failed", { error: err }),
  );
  const pollTimer = setInterval(() => {
    void pollScheduledWork().catch((err) => logger.error("Scheduled poll failed", { error: err }));
  }, WORKER_POLL_INTERVAL_MS);

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("NEXUS worker shutting down cleanly", { workerId, signal });
    clearInterval(heartbeatTimer);
    clearInterval(pollTimer);
    await Promise.allSettled(workers.map((w) => w.close()));
    await heartbeatClient.del(WORKER_HEARTBEAT_KEY).catch(() => undefined);
    heartbeatClient.disconnect();
    await db.$disconnect().catch(() => undefined);
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  logger.error("Fatal NEXUS worker startup error", { error: err });
  process.exit(1);
});
