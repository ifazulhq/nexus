import type { AuditResult, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { logger, redactLogData } from "@/lib/logging";

export interface AuditInput {
  workspaceId?: string | null;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  result: AuditResult;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Writes an append-only security/audit record with sensitive metadata redacted.
 * Never throws away audit failure silently — logs a redacted warning if persistence fails.
 */
export async function recordAuditEvent(input: AuditInput): Promise<void> {
  const safeMetadata = redactLogData(input.metadata ?? {}) as Prisma.InputJsonValue;
  try {
    await db.auditLog.create({
      data: {
        workspaceId: input.workspaceId ?? null,
        actorUserId: input.actorUserId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        result: input.result,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent?.slice(0, 512) ?? null,
        requestId: input.requestId ?? null,
        metadata: safeMetadata,
      },
    });
  } catch (error) {
    logger.warn("Failed to persist AuditLog event", {
      action: input.action,
      entityType: input.entityType,
      result: input.result,
      requestId: input.requestId,
      error,
    });
  }
}

export async function recordActivityEvent(input: {
  workspaceId: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const safeMetadata = redactLogData(input.metadata ?? {}) as Prisma.InputJsonValue;
  await db.activityEvent.create({
    data: {
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      metadata: safeMetadata,
    },
  });
}
