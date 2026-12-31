import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordAuditEvent } from "@/lib/audit";
import { getProviderSpec } from "@/domains/integrations/providers";
import { analyzeUrlOrMessage } from "./heuristics";

export async function getProtectSnapshot(
  workspaceId: string,
  userId: string,
  currentSessionToken?: string | null,
) {
  const [connections, sessions, analyses] = await Promise.all([
    db.integrationConnection.findMany({
      where: { workspaceId, userId },
      select: {
        id: true,
        provider: true,
        displayName: true,
        accountEmail: true,
        status: true,
        scopes: true,
        lastSyncedAt: true,
      },
      orderBy: { updatedAt: "desc" },
    }),
    db.session.findMany({
      where: { userId, expiresAt: { gt: new Date() } },
      select: {
        id: true,
        token: true,
        ipAddress: true,
        userAgent: true,
        createdAt: true,
        expiresAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    db.securityAnalysis.findMany({
      where: { workspaceId, ownerUserId: userId },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
  ]);

  return {
    connectedApps: connections.map((c) => {
      const spec = getProviderSpec(c.provider);
      const rawScopes = Array.isArray(c.scopes) ? (c.scopes as string[]) : [];
      return {
        id: c.id,
        provider: c.provider,
        displayName: c.displayName,
        accountEmail: c.accountEmail,
        status: c.status,
        lastSyncedAt: c.lastSyncedAt ? c.lastSyncedAt.toISOString() : null,
        scopes: rawScopes.map((scope) => ({
          scope,
          explanation:
            spec?.scopes.find((s) => s.scope === scope)?.explanation ??
            "Authorized provider permission scope.",
        })),
      };
    }),
    sessions: sessions.map((s) => ({
      id: s.id,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      createdAt: s.createdAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
      isCurrent: Boolean(currentSessionToken && s.token === currentSessionToken),
    })),
    analyses: analyses.map((a) => ({
      id: a.id,
      targetType: a.targetType,
      targetValue: a.targetValue,
      riskLevel: a.riskLevel,
      score: a.score,
      indicators: Array.isArray(a.indicators) ? a.indicators : [],
      guidance: a.guidance,
      source: a.source,
      createdAt: a.createdAt.toISOString(),
    })),
    disclaimers: {
      threatIntel:
        "Heuristic offline checks only — external threat-intelligence feeds are not configured. NEXUS never guarantees that a URL or message is safe.",
      passwordManager: "No custom password manager is included in NEXUS initial scope.",
    },
  };
}

export async function runSecurityAnalysis(
  workspaceId: string,
  ownerUserId: string,
  input: { targetType: "url" | "message"; targetValue: string },
) {
  const result = analyzeUrlOrMessage(input.targetType, input.targetValue);
  const created = await db.securityAnalysis.create({
    data: {
      workspaceId,
      ownerUserId,
      targetType: input.targetType,
      targetValue: input.targetValue.slice(0, 500),
      riskLevel: result.riskLevel,
      score: result.score,
      indicators: result.indicators as unknown as Prisma.InputJsonValue,
      guidance: result.guidance,
      source: "heuristic_offline",
    },
  });

  await recordAuditEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: "protect.analysis_run",
    entityType: "SecurityAnalysis",
    entityId: created.id,
    result: "SUCCESS",
    metadata: { targetType: input.targetType, riskLevel: result.riskLevel, score: result.score },
  });

  return {
    id: created.id,
    targetType: created.targetType,
    targetValue: created.targetValue,
    riskLevel: created.riskLevel,
    score: created.score,
    indicators: result.indicators,
    guidance: created.guidance,
    source: created.source,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function revokeUserSession(
  userId: string,
  sessionId: string,
  workspaceId?: string | null,
) {
  const existing = await db.session.findFirst({
    where: { id: sessionId, userId },
    select: { id: true },
  });
  if (!existing) throw new AppError("NOT_FOUND", "Session not found.", 404);
  await db.session.delete({ where: { id: sessionId } });
  await recordAuditEvent({
    workspaceId: workspaceId ?? null,
    actorUserId: userId,
    action: "protect.session_revoked",
    entityType: "Session",
    entityId: sessionId,
    result: "SUCCESS",
  });
  return { revoked: true, id: sessionId };
}
