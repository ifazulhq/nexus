import type { InsightSeverity, InsightStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { getFinanceSummary } from "@/domains/finance/service";

interface InsightCandidate {
  key: string;
  severity: InsightSeverity;
  title: string;
  summary: string;
  suggestedActionLabel: string;
  suggestedActionHref: string;
  sourceRefs: Array<{ type: string; id: string; title: string; href: string }>;
}

function serializeInsight(row: {
  id: string;
  severity: InsightSeverity;
  status: InsightStatus;
  title: string;
  summary: string;
  suggestedActionLabel: string | null;
  suggestedActionHref: string | null;
  sourceRefs: Prisma.JsonValue;
  snoozedUntil: Date | null;
  actedAt: Date | null;
  dismissedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    severity: row.severity,
    status: row.status,
    title: row.title,
    summary: row.summary,
    suggestedActionLabel: row.suggestedActionLabel,
    suggestedActionHref: row.suggestedActionHref,
    sourceRefs: Array.isArray(row.sourceRefs)
      ? (row.sourceRefs as Array<{ type: string; id: string; title: string; href: string }>)
      : [],
    snoozedUntil: row.snoozedUntil ? row.snoozedUntil.toISOString() : null,
    actedAt: row.actedAt ? row.actedAt.toISOString() : null,
    dismissedAt: row.dismissedAt ? row.dismissedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Generates deterministic, idempotent proactive insights strictly from authorized records
 * owned by or visible to the authenticated user. Zero fabricated numbers or mock alerts.
 */
export async function generateProactiveInsights(workspaceId: string, userId: string) {
  const now = new Date();
  const dateBucket = now.toISOString().slice(0, 10);
  const next24h = new Date(now.getTime() + 24 * 60 * 60_000);

  const [
    overdueTasks,
    upcomingEvents,
    dueReminders,
    pendingAgentApprovals,
    pendingWfApprovals,
    draftArtifacts,
    financeSummary,
  ] = await Promise.all([
    db.task.findMany({
      where: {
        workspaceId,
        archivedAt: null,
        status: { in: ["INBOX", "TODO", "IN_PROGRESS", "BLOCKED"] },
        dueAt: { lt: now },
      },
      select: { id: true, title: true },
      take: 5,
    }),
    db.calendarEvent.findMany({
      where: {
        workspaceId,
        status: "CONFIRMED",
        startAt: { gte: now, lte: next24h },
      },
      select: { id: true, title: true },
      take: 5,
    }),
    db.reminder.findMany({
      where: {
        workspaceId,
        userId,
        status: { in: ["PENDING", "SNOOZED"] },
        dueAt: { lte: now },
      },
      select: { id: true, title: true },
      take: 5,
    }),
    db.approval.count({
      where: {
        workspaceId,
        requestedByUserId: userId,
        decision: "PENDING",
        expiresAt: { gt: now },
      },
    }),
    db.workflowApproval.count({
      where: {
        workspaceId,
        requestedByUserId: userId,
        decision: "PENDING",
        expiresAt: { gt: now },
      },
    }),
    db.generatedArtifact.count({
      where: {
        workspaceId,
        ownerUserId: userId,
        status: "DRAFT",
      },
    }),
    getFinanceSummary({ workspaceId, ownerUserId: userId }).catch(() => null),
  ]);

  const candidates: InsightCandidate[] = [];

  if (overdueTasks.length > 0) {
    candidates.push({
      key: "overdue_tasks",
      severity: "URGENT",
      title: `${overdueTasks.length} overdue task(s) need attention`,
      summary: `Top overdue item: ${overdueTasks[0]!.title}. Reschedule or complete overdue work to keep today focused.`,
      suggestedActionLabel: "Open Tasks",
      suggestedActionHref: "/tasks",
      sourceRefs: overdueTasks.map((t) => ({
        type: "task",
        id: t.id,
        title: t.title,
        href: "/tasks",
      })),
    });
  }

  if (dueReminders.length > 0) {
    candidates.push({
      key: "due_reminders",
      severity: "URGENT",
      title: `${dueReminders.length} reminder(s) are due now`,
      summary: `Next due: ${dueReminders[0]!.title}. Dismiss, snooze, or dispatch from Schedule.`,
      suggestedActionLabel: "Open Schedule",
      suggestedActionHref: "/schedule",
      sourceRefs: dueReminders.map((r) => ({
        type: "reminder",
        id: r.id,
        title: r.title,
        href: "/schedule",
      })),
    });
  }

  if (pendingAgentApprovals + pendingWfApprovals > 0) {
    const total = pendingAgentApprovals + pendingWfApprovals;
    candidates.push({
      key: "pending_approvals",
      severity: "URGENT",
      title: `${total} pending approval(s) waiting`,
      summary: `${pendingAgentApprovals} agent approval(s) and ${pendingWfApprovals} workflow gate(s) require your review before executing.`,
      suggestedActionLabel: pendingAgentApprovals > 0 ? "Review Agent Plans" : "Open Workflows",
      suggestedActionHref: pendingAgentApprovals > 0 ? "/intelligence" : "/actions",
      sourceRefs: [],
    });
  }

  if (financeSummary && financeSummary.budgetAlerts.length > 0) {
    candidates.push({
      key: "budget_alerts",
      severity: "URGENT",
      title: `${financeSummary.budgetAlerts.length} budget alert(s) triggered`,
      summary: `Recorded spending reached threshold on: ${financeSummary.budgetAlerts
        .slice(0, 2)
        .map((b) => b.name)
        .join(", ")}.`,
      suggestedActionLabel: "Review Finance",
      suggestedActionHref: "/finance",
      sourceRefs: financeSummary.budgetAlerts.slice(0, 3).map((b) => ({
        type: "budget",
        id: b.id,
        title: b.name,
        href: "/finance",
      })),
    });
  }

  if (upcomingEvents.length > 0) {
    candidates.push({
      key: "upcoming_events",
      severity: "SUGGESTED",
      title: `${upcomingEvents.length} event(s) in the next 24 hours`,
      summary: `Upcoming: ${upcomingEvents[0]!.title}. Review agenda or prepare meeting notes in Create Studio.`,
      suggestedActionLabel: "View Schedule",
      suggestedActionHref: "/schedule",
      sourceRefs: upcomingEvents.map((e) => ({
        type: "event",
        id: e.id,
        title: e.title,
        href: "/schedule",
      })),
    });
  }

  if (financeSummary) {
    const renewingSoon = financeSummary.upcomingRenewals.filter((s) => s.daysUntil <= 7);
    if (renewingSoon.length > 0) {
      candidates.push({
        key: "renewals_7d",
        severity: "SUGGESTED",
        title: `${renewingSoon.length} subscription renewal(s) within 7 days`,
        summary: `Soonest: ${renewingSoon[0]!.name} (${renewingSoon[0]!.amount} ${renewingSoon[0]!.currency}). Verify whether you still want to keep it.`,
        suggestedActionLabel: "Check Subscriptions",
        suggestedActionHref: "/finance",
        sourceRefs: renewingSoon.slice(0, 3).map((s) => ({
          type: "subscription",
          id: s.id,
          title: s.name,
          href: "/finance",
        })),
      });
    }
  }

  if (draftArtifacts > 0) {
    candidates.push({
      key: "draft_artifacts",
      severity: "SUGGESTED",
      title: `${draftArtifacts} draft artifact(s) waiting for review`,
      summary: "Review citations, finalize edits, and export when ready.",
      suggestedActionLabel: "Open Create Studio",
      suggestedActionHref: "/create",
      sourceRefs: [],
    });
  }

  for (const c of candidates) {
    const dedupeKey = `insight:${workspaceId}:${userId}:${c.key}:${dateBucket}`;
    await db.proactiveInsight.upsert({
      where: { dedupeKey },
      update: {
        // Refresh title/summary while preserving user's dismiss/snooze/act choice!
        title: c.title,
        summary: c.summary,
        sourceRefs: c.sourceRefs as unknown as Prisma.InputJsonValue,
      },
      create: {
        workspaceId,
        userId,
        dedupeKey,
        severity: c.severity,
        status: "ACTIVE",
        title: c.title,
        summary: c.summary,
        suggestedActionLabel: c.suggestedActionLabel,
        suggestedActionHref: c.suggestedActionHref,
        sourceRefs: c.sourceRefs as unknown as Prisma.InputJsonValue,
      },
    });
  }

  return listProactiveInsights(workspaceId, userId);
}

export async function listProactiveInsights(workspaceId: string, userId: string) {
  const now = new Date();
  // Automatically re-activate expired snoozes
  await db.proactiveInsight.updateMany({
    where: {
      workspaceId,
      userId,
      status: "SNOOZED",
      snoozedUntil: { lte: now },
    },
    data: { status: "ACTIVE", snoozedUntil: null },
  });

  const rows = await db.proactiveInsight.findMany({
    where: {
      workspaceId,
      userId,
      status: { in: ["ACTIVE", "SNOOZED", "ACTED"] },
    },
    orderBy: [{ severity: "asc" }, { createdAt: "desc" }],
    take: 40,
  });

  return rows.map(serializeInsight);
}

export async function updateInsightStatus(input: {
  workspaceId: string;
  userId: string;
  insightId: string;
  action: "dismiss" | "snooze" | "act" | "restore";
  snoozeHours?: number;
}) {
  const existing = await db.proactiveInsight.findFirst({
    where: { id: input.insightId, workspaceId: input.workspaceId, userId: input.userId },
    select: { id: true },
  });
  if (!existing) throw new AppError("NOT_FOUND", "Insight not found.", 404);

  const now = new Date();
  const data: Prisma.ProactiveInsightUpdateInput =
    input.action === "dismiss"
      ? { status: "DISMISSED", dismissedAt: now, snoozedUntil: null }
      : input.action === "snooze"
        ? {
            status: "SNOOZED",
            snoozedUntil: new Date(now.getTime() + (input.snoozeHours ?? 24) * 3600_000),
          }
        : input.action === "act"
          ? { status: "ACTED", actedAt: now, snoozedUntil: null }
          : { status: "ACTIVE", dismissedAt: null, actedAt: null, snoozedUntil: null };

  const updated = await db.proactiveInsight.update({
    where: { id: input.insightId },
    data,
  });
  return serializeInsight(updated);
}
