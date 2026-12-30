import { PrismaClient } from "@prisma/client";
import { getFeatureAvailability } from "@/lib/env";
import type { HealthCheckStatus } from "@/types/api";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * Shared PrismaClient singleton to prevent connection exhaustion in development hot reload.
 */
export function getPrismaClient(): PrismaClient {
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = new PrismaClient({
      log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    });
  }
  return globalForPrisma.prisma;
}

export const db = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrismaClient();
    const value = Reflect.get(client, prop);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

/**
 * Performs a lightweight database connectivity check without returning credentials or raw errors.
 */
export async function checkDatabaseHealth(): Promise<{
  status: HealthCheckStatus;
  latencyMs?: number;
}> {
  const { databaseConfigured } = getFeatureAvailability();
  if (!databaseConfigured) {
    return { status: "unconfigured" };
  }

  const startedAt = performance.now();
  try {
    await getPrismaClient().$queryRaw`SELECT 1`;
    return {
      status: "healthy",
      latencyMs: Math.round(performance.now() - startedAt),
    };
  } catch {
    return {
      status: "unreachable",
      latencyMs: Math.round(performance.now() - startedAt),
    };
  }
}
