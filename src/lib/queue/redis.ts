import type { ConnectionOptions } from "bullmq";
import Redis from "ioredis";
import { getServerEnv } from "@/lib/env";
import { WORKER_HEARTBEAT_KEY } from "./constants";

export interface ParsedRedisConfig {
  url: string;
  connection: ConnectionOptions;
}

/**
 * Safely parses REDIS_URL into BullMQ ConnectionOptions without exposing credentials.
 */
export function parseRedisConnection(rawUrl?: string): ParsedRedisConfig | null {
  const urlStr = (rawUrl ?? getServerEnv().REDIS_URL).trim();
  if (!urlStr) return null;
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== "redis:" && parsed.protocol !== "rediss:") {
      return null;
    }
    const dbSegment = parsed.pathname.replace("/", "");
    const dbIndex = dbSegment && /^\d+$/.test(dbSegment) ? Number(dbSegment) : undefined;
    const connection: ConnectionOptions = {
      host: parsed.hostname || "localhost",
      port: parsed.port ? Number(parsed.port) : 6379,
      ...(parsed.username ? { username: decodeURIComponent(parsed.username) } : {}),
      ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
      ...(dbIndex !== undefined ? { db: dbIndex } : {}),
      ...(parsed.protocol === "rediss:" ? { tls: {} } : {}),
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
    };
    return { url: urlStr, connection };
  } catch {
    return null;
  }
}

export async function withShortRedisClient<T>(
  fn: (client: Redis) => Promise<T>,
  timeoutMs = 1_500,
): Promise<{ ok: true; value: T } | { ok: false; reason: "unconfigured" | "unreachable" }> {
  const cfg = parseRedisConnection();
  if (!cfg) return { ok: false, reason: "unconfigured" };

  const client = new Redis({
    ...(cfg.connection as Record<string, unknown>),
    connectTimeout: timeoutMs,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null,
    lazyConnect: true,
  });

  // Prevent unhandled error event crashes when Redis is down
  client.on("error", () => undefined);

  try {
    await Promise.race([
      client.connect(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("REDIS_TIMEOUT")), timeoutMs),
      ),
    ]);
    const value = await Promise.race([
      fn(client),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("REDIS_TIMEOUT")), timeoutMs),
      ),
    ]);
    return { ok: true, value };
  } catch {
    return { ok: false, reason: "unreachable" };
  } finally {
    client.disconnect();
  }
}

export async function checkRedisHealth(): Promise<{
  status: "healthy" | "unconfigured" | "unreachable";
  latencyMs?: number;
}> {
  const start = Date.now();
  const res = await withShortRedisClient((client) => client.ping());
  if (!res.ok) return { status: res.reason };
  return { status: "healthy", latencyMs: Date.now() - start };
}

export async function getWorkerHeartbeat(): Promise<{
  online: boolean;
  lastSeenAt: string | null;
  workerId: string | null;
}> {
  const res = await withShortRedisClient((client) => client.get(WORKER_HEARTBEAT_KEY));
  if (!res.ok || !res.value) {
    return { online: false, lastSeenAt: null, workerId: null };
  }
  try {
    const parsed = JSON.parse(res.value) as { workerId?: string; timestamp?: string };
    return {
      online: true,
      lastSeenAt: parsed.timestamp ?? null,
      workerId: parsed.workerId ?? null,
    };
  } catch {
    return { online: true, lastSeenAt: res.value, workerId: null };
  }
}
