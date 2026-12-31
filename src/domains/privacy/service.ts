import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordAuditEvent } from "@/lib/audit";
import { escapeCsvCell } from "@/domains/finance/csv";
import { getStorageAdapterForDriver } from "@/lib/storage";

export const CONSENT_DEFINITIONS = [
  {
    key: "ai_memory_processing",
    label: "Explicit AI memory storage",
    description:
      "Allow NEXUS to store memories you explicitly approve and index them for retrieval inside your own workspace.",
    version: "1.0",
  },
  {
    key: "analytics_workspace_metrics",
    label: "Local workspace analytics",
    description:
      "Compute personal productivity, habit, time allocation, and finance analytics strictly from your authorized database records.",
    version: "1.0",
  },
  {
    key: "email_notifications",
    label: "Optional email delivery",
    description:
      "Allow notification delivery via configured email adapters when enabled in Notifications settings (currently in-app only when unconfigured).",
    version: "1.0",
  },
  {
    key: "data_retention_notice",
    label: "Data export & deletion policy acknowledgement",
    description:
      "Confirms you understand how to export your workspace data and trigger permanent cascading account deletion.",
    version: "1.0",
  },
] as const;

export type ConsentKey = (typeof CONSENT_DEFINITIONS)[number]["key"];

export async function listUserConsents(userId: string) {
  const rows = await db.consentRecord.findMany({ where: { userId } });
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return CONSENT_DEFINITIONS.map((def) => {
    const saved = byKey.get(def.key);
    return {
      key: def.key,
      label: def.label,
      description: def.description,
      version: saved?.version ?? def.version,
      granted: saved?.granted ?? false,
      recordedAt: saved?.updatedAt.toISOString() ?? null,
    };
  });
}

export async function upsertUserConsent(input: {
  userId: string;
  key: ConsentKey;
  granted: boolean;
  note?: string;
  requestId?: string;
}) {
  const def = CONSENT_DEFINITIONS.find((d) => d.key === input.key);
  if (!def) {
    throw new AppError("VALIDATION_ERROR", "Unknown consent key.", 400);
  }
  const saved = await db.consentRecord.upsert({
    where: { userId_key: { userId: input.userId, key: input.key } },
    update: {
      granted: input.granted,
      version: def.version,
      note: input.note?.trim().slice(0, 300) ?? null,
      recordedAt: new Date(),
    },
    create: {
      userId: input.userId,
      key: input.key,
      granted: input.granted,
      version: def.version,
      note: input.note?.trim().slice(0, 300) ?? null,
    },
  });

  await recordAuditEvent({
    actorUserId: input.userId,
    action: "privacy.consent.updated",
    entityType: "consent_record",
    entityId: saved.id,
    result: "SUCCESS",
    requestId: input.requestId,
    metadata: { key: input.key, granted: input.granted, version: def.version },
  });

  return {
    key: def.key,
    label: def.label,
    description: def.description,
    version: saved.version,
    granted: saved.granted,
    recordedAt: saved.updatedAt.toISOString(),
  };
}

export async function listUserAuditLogs(userId: string, limit: number = 50) {
  const take = Math.min(Math.max(limit, 1), 100);
  const rows = await db.auditLog.findMany({
    where: { actorUserId: userId },
    select: {
      id: true,
      action: true,
      entityType: true,
      entityId: true,
      result: true,
      requestId: true,
      metadata: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take,
  });

  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    entityType: r.entityType,
    entityId: r.entityId,
    result: r.result,
    requestId: r.requestId,
    metadata: r.metadata,
    createdAt: r.createdAt.toISOString(),
  }));
}

/**
 * Full cross-domain personal data export (never includes password hashes, session tokens,
 * storage paths, or internal signing secrets).
 */
export async function exportFullUserData(userId: string, requestId?: string) {
  const [
    user,
    profile,
    preferences,
    consents,
    memberships,
    tasks,
    goals,
    habits,
    events,
    reminders,
    notifications,
    folders,
    notes,
    documents,
    receipts,
    accounts,
    transactions,
    budgets,
    subscriptions,
    savingsGoals,
    conversations,
    memories,
    aiUsage,
    auditLogs,
  ] = await Promise.all([
    db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        emailVerified: true,
        status: true,
        createdAt: true,
      },
    }),
    db.userProfile.findUnique({ where: { userId } }),
    db.userPreference.findMany({
      where: { userId },
      select: { key: true, value: true, updatedAt: true },
    }),
    db.consentRecord.findMany({
      where: { userId },
      select: { key: true, granted: true, version: true, updatedAt: true },
    }),
    db.workspaceMember.findMany({
      where: { userId },
      select: {
        role: true,
        status: true,
        joinedAt: true,
        workspace: { select: { id: true, name: true, type: true } },
      },
    }),
    db.task.findMany({ where: { createdByUserId: userId }, take: 5000 }),
    db.goal.findMany({
      where: { createdByUserId: userId },
      include: { milestones: true },
      take: 2000,
    }),
    db.habit.findMany({
      where: { createdByUserId: userId },
      include: { entries: true },
      take: 1000,
    }),
    db.calendarEvent.findMany({ where: { createdByUserId: userId }, take: 5000 }),
    db.reminder.findMany({ where: { userId }, take: 5000 }),
    db.notification.findMany({ where: { userId }, take: 2000 }),
    db.folder.findMany({ where: { ownerUserId: userId }, take: 1000 }),
    db.note.findMany({
      where: { ownerUserId: userId },
      include: {
        versions: { select: { id: true, versionNumber: true, title: true, createdAt: true } },
      },
      take: 2000,
    }),
    db.document.findMany({
      where: { ownerUserId: userId },
      select: {
        id: true,
        originalName: true,
        mimeType: true,
        sizeBytes: true,
        checksum: true,
        processingStatus: true,
        extractedTextStatus: true,
        isReceipt: true,
        createdAt: true,
      },
      take: 2000,
    }),
    db.receiptExtraction.findMany({ where: { ownerUserId: userId }, take: 2000 }),
    db.financialAccount.findMany({ where: { ownerUserId: userId }, take: 500 }),
    db.transaction.findMany({ where: { ownerUserId: userId }, take: 10000 }),
    db.budget.findMany({ where: { ownerUserId: userId }, take: 500 }),
    db.subscription.findMany({ where: { ownerUserId: userId }, take: 500 }),
    db.savingsGoal.findMany({
      where: { ownerUserId: userId },
      include: { contributions: true },
      take: 500,
    }),
    db.aIConversation.findMany({ where: { userId }, include: { messages: true }, take: 1000 }),
    db.memory.findMany({ where: { userId }, take: 1000 }),
    db.aIUsageRecord.findMany({ where: { userId }, take: 5000 }),
    db.auditLog.findMany({
      where: { actorUserId: userId },
      select: { action: true, entityType: true, result: true, requestId: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
  ]);

  if (!user) {
    throw new AppError("NOT_FOUND", "User account not found.", 404);
  }

  await recordAuditEvent({
    actorUserId: userId,
    action: "privacy.data_export.downloaded",
    entityType: "user",
    entityId: userId,
    result: "SUCCESS",
    requestId,
    metadata: { format: "json" },
  });

  return {
    exportedAt: new Date().toISOString(),
    formatVersion: "1.0",
    user,
    profile,
    preferences,
    consents,
    workspaces: memberships,
    productivity: { tasks, goals, habits },
    schedule: { events, reminders, notifications },
    knowledge: { folders, notes },
    documents: { metadataOnly: documents, receiptExtractions: receipts },
    finance: { accounts, transactions, budgets, subscriptions, savingsGoals },
    intelligence: { conversations, memories, usageRecords: aiUsage },
    auditLogs,
  };
}

export async function exportFullUserSummaryCsv(
  userId: string,
  requestId?: string,
): Promise<string> {
  const [tasks, transactions, notes, auditLogs] = await Promise.all([
    db.task.findMany({
      where: { createdByUserId: userId },
      select: { id: true, title: true, status: true, createdAt: true },
      take: 5000,
    }),
    db.transaction.findMany({
      where: { ownerUserId: userId },
      select: {
        id: true,
        type: true,
        amount: true,
        currency: true,
        merchant: true,
        occurredAt: true,
      },
      take: 5000,
    }),
    db.note.findMany({
      where: { ownerUserId: userId },
      select: { id: true, title: true, updatedAt: true },
      take: 2000,
    }),
    db.auditLog.findMany({
      where: { actorUserId: userId },
      select: { id: true, action: true, result: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
  ]);

  await recordAuditEvent({
    actorUserId: userId,
    action: "privacy.data_export.downloaded",
    entityType: "user",
    entityId: userId,
    result: "SUCCESS",
    requestId,
    metadata: { format: "csv" },
  });

  const header = [
    "entity_type",
    "id",
    "title_or_action",
    "status_or_type",
    "amount_currency",
    "date",
  ].join(",");
  const rows: string[] = [header];

  for (const t of tasks) {
    rows.push(
      [
        "task",
        escapeCsvCell(t.id),
        escapeCsvCell(t.title),
        escapeCsvCell(t.status),
        "",
        escapeCsvCell(t.createdAt.toISOString()),
      ].join(","),
    );
  }
  for (const tx of transactions) {
    rows.push(
      [
        "transaction",
        escapeCsvCell(tx.id),
        escapeCsvCell(tx.merchant ?? "Transaction"),
        escapeCsvCell(tx.type),
        escapeCsvCell(`${tx.amount.toString()} ${tx.currency}`),
        escapeCsvCell(tx.occurredAt.toISOString()),
      ].join(","),
    );
  }
  for (const n of notes) {
    rows.push(
      [
        "note",
        escapeCsvCell(n.id),
        escapeCsvCell(n.title),
        "ACTIVE",
        "",
        escapeCsvCell(n.updatedAt.toISOString()),
      ].join(","),
    );
  }
  for (const a of auditLogs) {
    rows.push(
      [
        "audit_log",
        escapeCsvCell(a.id),
        escapeCsvCell(a.action),
        escapeCsvCell(a.result),
        "",
        escapeCsvCell(a.createdAt.toISOString()),
      ].join(","),
    );
  }

  return rows.join("\r\n");
}

/**
 * Deletes an account with documented cascade and safe shared-workspace guard.
 * Refuses deletion if the user owns a SHARED workspace with other active members so nobody else loses shared data.
 */
export async function deleteUserAccountWithCascade(input: {
  userId: string;
  confirmEmail: string;
  confirmPhrase: string;
  requestId?: string;
}) {
  if (input.confirmPhrase.trim() !== "DELETE") {
    throw new AppError(
      "VALIDATION_ERROR",
      'Type "DELETE" to confirm permanent account deletion.',
      400,
    );
  }

  const user = await db.user.findUnique({
    where: { id: input.userId },
    select: { id: true, email: true },
  });
  if (!user) {
    throw new AppError("NOT_FOUND", "User account not found.", 404);
  }
  if (user.email.toLowerCase() !== input.confirmEmail.trim().toLowerCase()) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Confirmation email does not match your account email.",
      400,
    );
  }

  // Guard shared workspaces with other active members
  const ownedShared = await db.workspace.findMany({
    where: { ownerUserId: input.userId, type: "SHARED" },
    include: {
      members: {
        where: { status: "ACTIVE", NOT: { userId: input.userId } },
        select: { id: true },
      },
    },
  });
  const blocking = ownedShared.filter((w) => w.members.length > 0);
  if (blocking.length > 0) {
    throw new AppError(
      "CONFLICT",
      `Cannot delete account while owning shared workspace(s) with other active members: ${blocking.map((w) => w.name).join(", ")}. Remove other members or delete those shared workspaces first.`,
      409,
    );
  }

  // Delete all stored document bytes owned by this user BEFORE dropping DB rows
  const docs = await db.document.findMany({
    where: { ownerUserId: input.userId },
    select: { id: true, storageDriver: true, storageKey: true },
  });

  await db.$transaction(async (tx) => {
    // Delete owned workspaces (cascades tasks, goals, habits, events, notes, documents, finance, AI)
    await tx.workspace.deleteMany({ where: { ownerUserId: input.userId } });
    // Anonymize existing audit logs before removing user (actorUserId becomes null via onDelete: SetNull)
    await tx.auditLog.updateMany({
      where: { actorUserId: input.userId },
      data: { ipAddress: null, userAgent: null },
    });
    // Record anonymized final deletion event
    await tx.auditLog.create({
      data: {
        actorUserId: null,
        action: "user.account.deleted",
        entityType: "user",
        result: "SUCCESS",
        requestId: input.requestId ?? null,
        metadata: { deletedDocumentsCount: docs.length },
      },
    });
    await tx.user.delete({ where: { id: input.userId } });
  });

  // Clean up physical bytes safely after DB commit
  for (const doc of docs) {
    await getStorageAdapterForDriver(doc.storageDriver)
      .delete(doc.storageKey)
      .catch(() => undefined);
  }

  return { deleted: true, deletedDocumentsCount: docs.length };
}
