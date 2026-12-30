import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordActivityEvent, recordAuditEvent } from "@/lib/audit";
import { normalizeWorkspaceSlug } from "@/domains/workspace/schemas";
import type { CompleteOnboardingInput, UpdateProfileInput } from "./schemas";

function buildUniqueSlug(name: string): string {
  const suffix = randomBytes(4).toString("hex");
  return `${normalizeWorkspaceSlug(name)}-${suffix}`;
}

/**
 * Idempotently provisions a user's UserProfile and PERSONAL workspace on first account creation.
 */
export async function ensureUserBootstrapped(input: {
  userId: string;
  name: string;
  email: string;
  requestId?: string | null;
}): Promise<{ personalWorkspaceId: string }> {
  const displayName = input.name.trim() || input.email.split("@")[0] || "NEXUS User";

  const result = await db.$transaction(async (tx) => {
    await tx.userProfile.upsert({
      where: { userId: input.userId },
      update: {},
      create: {
        userId: input.userId,
        displayName,
        locale: "en-US",
        timezone: "UTC",
        dateFormat: "yyyy-MM-dd",
        timeFormat: "HOUR_24",
        weekStart: "MONDAY",
        selectedModules: ["dashboard", "schedule", "goals_tasks", "knowledge"],
        initialWidgets: [
          "daily_briefing",
          "agenda",
          "priority_tasks",
          "goal_progress",
          "habit_tracker",
          "recent_notes",
          "quick_actions",
        ],
      },
    });

    const existingPersonal = await tx.workspace.findFirst({
      where: {
        ownerUserId: input.userId,
        type: "PERSONAL",
      },
      select: { id: true },
    });

    if (existingPersonal) {
      await tx.workspaceMember.upsert({
        where: {
          workspaceId_userId: {
            workspaceId: existingPersonal.id,
            userId: input.userId,
          },
        },
        update: { status: "ACTIVE", role: "OWNER" },
        create: {
          workspaceId: existingPersonal.id,
          userId: input.userId,
          role: "OWNER",
          status: "ACTIVE",
        },
      });
      return { personalWorkspaceId: existingPersonal.id, createdWorkspace: false };
    }

    const workspace = await tx.workspace.create({
      data: {
        name: "Personal",
        slug: buildUniqueSlug(`${displayName}-personal`),
        type: "PERSONAL",
        ownerUserId: input.userId,
        members: {
          create: {
            userId: input.userId,
            role: "OWNER",
            status: "ACTIVE",
          },
        },
      },
      select: { id: true },
    });

    return { personalWorkspaceId: workspace.id, createdWorkspace: true };
  });

  if (result.createdWorkspace) {
    await Promise.all([
      recordActivityEvent({
        workspaceId: result.personalWorkspaceId,
        actorUserId: input.userId,
        action: "workspace.created",
        entityType: "workspace",
        entityId: result.personalWorkspaceId,
        metadata: { type: "PERSONAL" },
      }),
      recordAuditEvent({
        workspaceId: result.personalWorkspaceId,
        actorUserId: input.userId,
        action: "user.bootstrapped",
        entityType: "user",
        entityId: input.userId,
        result: "SUCCESS",
        requestId: input.requestId,
      }),
    ]);
  }

  return { personalWorkspaceId: result.personalWorkspaceId };
}

export async function getMe(userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      emailVerified: true,
      image: true,
      status: true,
      createdAt: true,
      profile: {
        select: {
          displayName: true,
          locale: true,
          timezone: true,
          dateFormat: true,
          timeFormat: true,
          weekStart: true,
          onboardingCompletedAt: true,
          selectedModules: true,
          initialWidgets: true,
          aiMemoryAcknowledged: true,
          updatedAt: true,
        },
      },
      preferences: {
        select: {
          key: true,
          value: true,
          updatedAt: true,
        },
        orderBy: { key: "asc" },
      },
      memberships: {
        where: { status: "ACTIVE" },
        select: {
          role: true,
          workspace: {
            select: {
              id: true,
              name: true,
              slug: true,
              type: true,
              createdAt: true,
            },
          },
        },
        orderBy: { joinedAt: "asc" },
      },
    },
  });

  if (!user) {
    throw new AppError("NOT_FOUND", "User account not found.", 404);
  }

  return user;
}

export async function updateMe(userId: string, input: UpdateProfileInput, requestId?: string) {
  const updated = await db.$transaction(async (tx) => {
    if (input.displayName !== undefined) {
      await tx.user.update({
        where: { id: userId },
        data: { name: input.displayName },
      });
    }

    return tx.userProfile.upsert({
      where: { userId },
      update: {
        ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
        ...(input.locale !== undefined ? { locale: input.locale } : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.dateFormat !== undefined ? { dateFormat: input.dateFormat } : {}),
        ...(input.timeFormat !== undefined ? { timeFormat: input.timeFormat } : {}),
        ...(input.weekStart !== undefined ? { weekStart: input.weekStart } : {}),
      },
      create: {
        userId,
        displayName: input.displayName ?? "NEXUS User",
        locale: input.locale ?? "en-US",
        timezone: input.timezone ?? "UTC",
        dateFormat: input.dateFormat ?? "yyyy-MM-dd",
        timeFormat: input.timeFormat ?? "HOUR_24",
        weekStart: input.weekStart ?? "MONDAY",
      },
    });
  });

  await recordAuditEvent({
    actorUserId: userId,
    action: "profile.updated",
    entityType: "user_profile",
    entityId: userId,
    result: "SUCCESS",
    requestId,
    metadata: { updatedFields: Object.keys(input) },
  });

  return updated;
}

export async function completeOnboarding(
  userId: string,
  input: CompleteOnboardingInput,
  requestId?: string,
) {
  const profile = await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { name: input.displayName },
    });

    return tx.userProfile.upsert({
      where: { userId },
      update: {
        displayName: input.displayName,
        locale: input.locale,
        timezone: input.timezone,
        dateFormat: input.dateFormat,
        timeFormat: input.timeFormat,
        weekStart: input.weekStart,
        selectedModules: input.selectedModules,
        initialWidgets: input.initialWidgets,
        aiMemoryAcknowledged: input.aiMemoryAcknowledged,
        onboardingCompletedAt: new Date(),
      },
      create: {
        userId,
        displayName: input.displayName,
        locale: input.locale,
        timezone: input.timezone,
        dateFormat: input.dateFormat,
        timeFormat: input.timeFormat,
        weekStart: input.weekStart,
        selectedModules: input.selectedModules,
        initialWidgets: input.initialWidgets,
        aiMemoryAcknowledged: input.aiMemoryAcknowledged,
        onboardingCompletedAt: new Date(),
      },
    });
  });

  await recordAuditEvent({
    actorUserId: userId,
    action: "onboarding.completed",
    entityType: "user_profile",
    entityId: userId,
    result: "SUCCESS",
    requestId,
    metadata: {
      moduleCount: input.selectedModules.length,
      widgetCount: input.initialWidgets.length,
      aiMemoryAcknowledged: input.aiMemoryAcknowledged,
    },
  });

  return profile;
}

export async function listUserSessions(userId: string, currentSessionId: string) {
  const sessions = await db.session.findMany({
    where: {
      userId,
      expiresAt: { gt: new Date() },
    },
    select: {
      id: true,
      createdAt: true,
      updatedAt: true,
      expiresAt: true,
      ipAddress: true,
      userAgent: true,
    },
    orderBy: { updatedAt: "desc" },
  });

  return sessions.map((session) => ({
    ...session,
    isCurrent: session.id === currentSessionId,
  }));
}

export async function revokeUserSession(
  userId: string,
  sessionId: string,
  requestId?: string,
): Promise<void> {
  const existing = await db.session.findFirst({
    where: { id: sessionId, userId },
    select: { id: true },
  });

  if (!existing) {
    throw new AppError("NOT_FOUND", "Session not found.", 404);
  }

  await db.session.delete({
    where: { id: existing.id },
  });

  await recordAuditEvent({
    actorUserId: userId,
    action: "session.revoked",
    entityType: "session",
    entityId: existing.id,
    result: "SUCCESS",
    requestId,
  });
}

export async function exportIdentityData(userId: string, requestId?: string) {
  const [user, auditLogs] = await Promise.all([
    getMe(userId),
    db.auditLog.findMany({
      where: { actorUserId: userId },
      select: {
        id: true,
        action: true,
        entityType: true,
        result: true,
        metadata: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 250,
    }),
  ]);

  await recordAuditEvent({
    actorUserId: userId,
    action: "privacy.export_requested",
    entityType: "user",
    entityId: userId,
    result: "SUCCESS",
    requestId,
  });

  return {
    exportedAt: new Date().toISOString(),
    scope: "phase_a2_identity_and_workspaces",
    account: user,
    recentAuditEvents: auditLogs,
  };
}
