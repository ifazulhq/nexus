import { checkDatabaseHealth, db } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { AppError } from "@/lib/api/response";
import { recordAuditEvent } from "@/lib/audit";

const DEFAULT_FLAGS: ReadonlyArray<{ key: string; description: string; enabled: boolean }> = [
  {
    key: "maintenance_mode",
    description: "Display safe maintenance notice without blocking health checks.",
    enabled: false,
  },
  {
    key: "ai_chat_enabled",
    description: "Enable AI Intelligence chat when provider keys are configured.",
    enabled: true,
  },
  {
    key: "voice_console_enabled",
    description: "Allow Voice push-to-talk console across workspaces.",
    enabled: true,
  },
  {
    key: "billing_upgrades_enabled",
    description: "Show self-serve Stripe Checkout upgrade button when configured.",
    enabled: true,
  },
];

export function isOpsAdminEmail(email: string): boolean {
  const allowlistRaw = getServerEnv().OPS_ADMIN_EMAILS;
  if (!allowlistRaw || allowlistRaw.trim().length === 0) return false;
  const allow = allowlistRaw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return allow.includes(email.trim().toLowerCase());
}

export function assertOpsAdmin(email: string): void {
  if (!isOpsAdminEmail(email)) {
    throw new AppError(
      "FORBIDDEN",
      "Operational administration is restricted to accounts listed in OPS_ADMIN_EMAILS.",
      403,
    );
  }
}

export async function ensureDefaultFeatureFlags(): Promise<void> {
  for (const flag of DEFAULT_FLAGS) {
    await db.featureFlag.upsert({
      where: { key: flag.key },
      update: {},
      create: flag,
    });
  }
}

/**
 * Returns strictly operational telemetry & feature flags.
 * NO private user content (notes, transactions, emails, wellness logs, documents, AI messages)
 * is queried or exposed.
 */
export async function getOpsAdminSnapshot() {
  await ensureDefaultFeatureFlags();

  const startOfMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));

  const [
    dbHealth,
    userCount,
    workspaceCount,
    failedWorkflowRuns,
    integrationErrors,
    aiAgg,
    storageAgg,
    flags,
    recentAudits,
  ] = await Promise.all([
    checkDatabaseHealth(),
    db.user.count(),
    db.workspace.count(),
    db.workflowRun.findMany({
      where: { status: { in: ["FAILED", "CANCELLED"] } },
      select: { id: true, status: true, errorMessage: true, startedAt: true, completedAt: true },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
    db.integrationConnection.findMany({
      where: { status: { in: ["NEEDS_REAUTH", "ERROR"] } },
      select: { id: true, provider: true, status: true, lastError: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      take: 15,
    }),
    db.aIUsageRecord.aggregate({
      where: { createdAt: { gte: startOfMonth } },
      _sum: { totalTokens: true, estimatedCostUsd: true },
      _count: { _all: true },
    }),
    db.document.aggregate({
      _sum: { sizeBytes: true },
      _count: { _all: true },
    }),
    db.featureFlag.findMany({ orderBy: { key: "asc" } }),
    db.auditLog.findMany({
      select: { id: true, action: true, entityType: true, result: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);

  return {
    health: {
      database: dbHealth,
      redisConfigured: getServerEnv().REDIS_URL.trim().length > 0,
      stripeConfigured: getServerEnv().STRIPE_SECRET_KEY.trim().length > 0,
    },
    counts: {
      users: userCount,
      workspaces: workspaceCount,
      documents: storageAgg._count._all,
      storageBytes: Number(storageAgg._sum.sizeBytes ?? 0),
      monthlyAiCalls: aiAgg._count._all,
      monthlyAiTokens: aiAgg._sum.totalTokens ?? 0,
      monthlyAiEstimatedUsd: aiAgg._sum.estimatedCostUsd
        ? Number(aiAgg._sum.estimatedCostUsd.toString())
        : 0,
    },
    failedJobs: failedWorkflowRuns.map((r) => ({
      id: r.id,
      status: r.status,
      errorSummary: (r.errorMessage ?? "").slice(0, 160),
      startedAt: r.startedAt ? r.startedAt.toISOString() : null,
      finishedAt: r.completedAt ? r.completedAt.toISOString() : null,
    })),
    integrationErrors: integrationErrors.map((e) => ({
      id: e.id,
      provider: e.provider,
      status: e.status,
      lastError: (e.lastError ?? "").slice(0, 160),
      updatedAt: e.updatedAt.toISOString(),
    })),
    flags: flags.map((f) => ({
      key: f.key,
      description: f.description,
      enabled: f.enabled,
      updatedBy: f.updatedBy,
      updatedAt: f.updatedAt.toISOString(),
    })),
    recentAudits: recentAudits.map((a) => ({
      id: a.id,
      action: a.action,
      entityType: a.entityType,
      result: a.result,
      createdAt: a.createdAt.toISOString(),
    })),
    privacyBoundary:
      "Operational telemetry only. Ops Admin never exposes private user notes, messages, finances, wellness logs, documents, or AI conversations.",
  };
}

export async function toggleFeatureFlag(actorUserId: string, key: string, enabled: boolean) {
  const existing = await db.featureFlag.findUnique({ where: { key } });
  if (!existing) throw new AppError("NOT_FOUND", `Feature flag "${key}" not found.`, 404);

  const updated = await db.featureFlag.update({
    where: { key },
    data: { enabled, updatedBy: actorUserId },
  });

  await recordAuditEvent({
    actorUserId,
    action: "admin.feature_flag_updated",
    entityType: "FeatureFlag",
    entityId: key,
    result: "SUCCESS",
    metadata: { enabled },
  });

  return {
    key: updated.key,
    description: updated.description,
    enabled: updated.enabled,
    updatedBy: updated.updatedBy,
    updatedAt: updated.updatedAt.toISOString(),
  };
}
