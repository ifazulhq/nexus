import type { IntegrationStatus, Prisma } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordAuditEvent } from "@/lib/audit";
import {
  buildCredentialAad,
  constantTimeHexEqual,
  createPkcePair,
  decryptSecret,
  encryptSecret,
  isEncryptionKeyValid,
  sha256Hex,
} from "@/lib/crypto/envelope";
import { INTEGRATION_PROVIDERS, getProviderOAuthCredentials, getProviderSpec } from "./providers";
import {
  getIntegrationAdapter,
  getIntegrationCallbackUrl,
  type OAuthTokenBundle,
} from "./adapters";

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

function serializeConnectionPublic(conn: {
  id: string;
  provider: string;
  displayName: string;
  accountEmail: string | null;
  status: IntegrationStatus;
  scopes: Prisma.JsonValue;
  expiresAt: Date | null;
  lastSyncedAt: Date | null;
  lastError: string | null;
  syncedItemCount: number;
  hasSyncCursor: boolean;
  updatedAt: Date;
}) {
  return {
    id: conn.id,
    provider: conn.provider,
    displayName: conn.displayName,
    accountEmail: conn.accountEmail,
    status: conn.status,
    scopes: Array.isArray(conn.scopes) ? (conn.scopes as string[]) : [],
    expiresAt: conn.expiresAt ? conn.expiresAt.toISOString() : null,
    lastSyncedAt: conn.lastSyncedAt ? conn.lastSyncedAt.toISOString() : null,
    lastError: conn.lastError,
    syncedItemCount: conn.syncedItemCount,
    hasSyncCursor: conn.hasSyncCursor,
    updatedAt: conn.updatedAt.toISOString(),
  };
}

export async function listIntegrations(workspaceId: string, userId: string) {
  const rows = await db.integrationConnection.findMany({
    where: { workspaceId, userId },
    select: {
      id: true,
      provider: true,
      displayName: true,
      accountEmail: true,
      status: true,
      scopes: true,
      expiresAt: true,
      lastSyncedAt: true,
      lastError: true,
      syncedItemCount: true,
      syncCursor: true,
      updatedAt: true,
    },
  });

  const byProvider = new Map(rows.map((r) => [r.provider, r]));
  const encryptionReady = isEncryptionKeyValid();

  return {
    encryptionReady,
    providers: INTEGRATION_PROVIDERS.map((spec) => {
      const creds = getProviderOAuthCredentials(spec);
      const row = byProvider.get(spec.id);
      const configured = spec.implemented && creds.configured && encryptionReady;

      return {
        id: spec.id,
        name: spec.name,
        category: spec.category,
        description: spec.description,
        implemented: spec.implemented,
        configured,
        supportsWebhooks: spec.supportsWebhooks,
        requiredEnvKeys: spec.requiredEnvKeys,
        scopes: spec.scopes,
        docsNote: spec.docsNote,
        connection: row
          ? serializeConnectionPublic({
              ...row,
              hasSyncCursor: Boolean(row.syncCursor),
            })
          : null,
        effectiveStatus: row
          ? row.status
          : configured
            ? ("NOT_CONNECTED" as const)
            : ("NOT_CONFIGURED" as const),
      };
    }),
  };
}

export async function startOAuthConnection(input: {
  workspaceId: string;
  userId: string;
  providerId: string;
  requestId?: string;
}) {
  const spec = getProviderSpec(input.providerId);
  if (!spec || !spec.implemented) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Integration "${input.providerId}" is not implemented yet.`,
      400,
    );
  }
  if (!isEncryptionKeyValid()) {
    throw new AppError(
      "VALIDATION_ERROR",
      "ENCRYPTION_KEY must be a valid 32-byte base64 or hex key before connecting integrations.",
      400,
    );
  }
  const creds = getProviderOAuthCredentials(spec);
  if (!creds.configured) {
    throw new AppError(
      "VALIDATION_ERROR",
      `${spec.name} is not configured (${spec.requiredEnvKeys.join(", ")} missing in .env).`,
      400,
    );
  }

  const state = randomBytes(24).toString("base64url");
  const stateHash = sha256Hex(state);
  const { codeVerifier, codeChallenge } = createPkcePair();
  const aad = buildCredentialAad(input.userId, input.workspaceId, spec.id);
  const verifierEnc = encryptSecret(codeVerifier, aad);
  const expiresAt = new Date(Date.now() + OAUTH_STATE_TTL_MS);

  const conn = await db.integrationConnection.upsert({
    where: {
      userId_workspaceId_provider: {
        userId: input.userId,
        workspaceId: input.workspaceId,
        provider: spec.id,
      },
    },
    update: {
      status: "AUTHORIZATION_STARTED",
      oauthStateHash: stateHash,
      oauthCodeVerifierEnc: verifierEnc,
      oauthStateExpiresAt: expiresAt,
      scopes: spec.scopes.map((s) => s.scope),
      lastError: null,
    },
    create: {
      userId: input.userId,
      workspaceId: input.workspaceId,
      provider: spec.id,
      displayName: spec.name,
      status: "AUTHORIZATION_STARTED",
      oauthStateHash: stateHash,
      oauthCodeVerifierEnc: verifierEnc,
      oauthStateExpiresAt: expiresAt,
      scopes: spec.scopes.map((s) => s.scope),
    },
  });

  const authorizationUrl = getIntegrationAdapter().buildAuthorizationUrl({
    spec,
    redirectUri: getIntegrationCallbackUrl(spec.id),
    state,
    codeChallenge,
  });

  await recordAuditEvent({
    workspaceId: input.workspaceId,
    actorUserId: input.userId,
    action: "integration.oauth.started",
    entityType: "integration_connection",
    entityId: conn.id,
    result: "SUCCESS",
    requestId: input.requestId,
    metadata: { provider: spec.id, scopeCount: spec.scopes.length },
  });

  return {
    connectionId: conn.id,
    provider: spec.id,
    authorizationUrl,
    scopes: spec.scopes,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function completeOAuthCallback(input: {
  workspaceId: string;
  userId: string;
  providerId: string;
  code: string;
  state: string;
  requestId?: string;
}) {
  const spec = getProviderSpec(input.providerId);
  if (!spec || !spec.implemented) {
    throw new AppError("VALIDATION_ERROR", "Unsupported provider callback.", 400);
  }

  const conn = await db.integrationConnection.findUnique({
    where: {
      userId_workspaceId_provider: {
        userId: input.userId,
        workspaceId: input.workspaceId,
        provider: spec.id,
      },
    },
  });

  if (
    !conn ||
    conn.status !== "AUTHORIZATION_STARTED" ||
    !conn.oauthStateHash ||
    !conn.oauthCodeVerifierEnc ||
    !conn.oauthStateExpiresAt
  ) {
    throw new AppError("CONFLICT", "No active OAuth authorization session found.", 409);
  }

  if (conn.oauthStateExpiresAt.getTime() <= Date.now()) {
    await db.integrationConnection.update({
      where: { id: conn.id },
      data: {
        status: "ERROR",
        oauthStateHash: null,
        oauthCodeVerifierEnc: null,
        oauthStateExpiresAt: null,
        lastError: "OAuth state expired before callback completed.",
      },
    });
    throw new AppError("CONFLICT", "OAuth authorization expired. Please retry.", 409);
  }

  if (!constantTimeHexEqual(conn.oauthStateHash, sha256Hex(input.state))) {
    await recordAuditEvent({
      workspaceId: input.workspaceId,
      actorUserId: input.userId,
      action: "integration.oauth.state_mismatch",
      entityType: "integration_connection",
      entityId: conn.id,
      result: "FAILURE",
      requestId: input.requestId,
      metadata: { provider: spec.id },
    });
    throw new AppError("FORBIDDEN", "Invalid OAuth state token.", 403);
  }

  const aad = buildCredentialAad(input.userId, input.workspaceId, spec.id);
  const codeVerifier = decryptSecret(conn.oauthCodeVerifierEnc, aad);

  const tokens = await getIntegrationAdapter().exchangeCode({
    spec,
    code: input.code,
    redirectUri: getIntegrationCallbackUrl(spec.id),
    codeVerifier,
  });

  const encryptedCredentials = encryptSecret(JSON.stringify(tokens), aad);
  const updated = await db.integrationConnection.update({
    where: { id: conn.id },
    data: {
      status: "CONNECTED",
      encryptedCredentials,
      accountEmail: tokens.accountEmail ?? null,
      expiresAt: tokens.expiresAtIso ? new Date(tokens.expiresAtIso) : null,
      oauthStateHash: null,
      oauthCodeVerifierEnc: null,
      oauthStateExpiresAt: null,
      lastError: null,
    },
  });

  await recordAuditEvent({
    workspaceId: input.workspaceId,
    actorUserId: input.userId,
    action: "integration.connected",
    entityType: "integration_connection",
    entityId: updated.id,
    result: "SUCCESS",
    requestId: input.requestId,
    metadata: { provider: spec.id },
  });

  return serializeConnectionPublic({
    ...updated,
    hasSyncCursor: Boolean(updated.syncCursor),
  });
}

export async function syncIntegrationConnection(input: {
  workspaceId: string;
  userId: string;
  connectionId: string;
  requestId?: string;
}) {
  const conn = await db.integrationConnection.findFirst({
    where: {
      id: input.connectionId,
      workspaceId: input.workspaceId,
      userId: input.userId,
    },
  });
  if (!conn) {
    throw new AppError("NOT_FOUND", "Integration connection not found.", 404);
  }
  if (conn.status === "DISCONNECTED" || !conn.encryptedCredentials) {
    throw new AppError("CONFLICT", "Integration is disconnected. Connect again to sync.", 409);
  }

  const spec = getProviderSpec(conn.provider);
  if (!spec || !spec.implemented) {
    throw new AppError("VALIDATION_ERROR", "Provider sync adapter not implemented.", 400);
  }

  await db.integrationConnection.update({
    where: { id: conn.id },
    data: { status: "SYNCING", lastError: null },
  });

  const aad = buildCredentialAad(input.userId, input.workspaceId, conn.provider);
  let tokens: OAuthTokenBundle;
  try {
    tokens = JSON.parse(decryptSecret(conn.encryptedCredentials, aad)) as OAuthTokenBundle;
  } catch {
    await db.integrationConnection.update({
      where: { id: conn.id },
      data: {
        status: "NEEDS_REAUTH",
        lastError: "Stored credentials could not be decrypted. Please reconnect.",
      },
    });
    throw new AppError("UNAUTHORIZED", "Credentials unreadable; reconnect required.", 401);
  }

  const adapter = getIntegrationAdapter();

  try {
    // Refresh access token if expiring within 2 minutes
    if (
      tokens.expiresAtIso &&
      Date.parse(tokens.expiresAtIso) <= Date.now() + 120_000 &&
      tokens.refreshToken
    ) {
      tokens = await adapter.refreshToken({ spec, refreshToken: tokens.refreshToken });
      await db.integrationConnection.update({
        where: { id: conn.id },
        data: {
          encryptedCredentials: encryptSecret(JSON.stringify(tokens), aad),
          expiresAt: tokens.expiresAtIso ? new Date(tokens.expiresAtIso) : null,
        },
      });
    }

    const result = await adapter.sync({
      spec,
      accessToken: tokens.accessToken,
      cursor: conn.syncCursor,
    });

    // Deduplicate strictly by `(workspaceId, externalProviderId)`
    for (const ev of result.events) {
      await db.calendarEvent.upsert({
        where: {
          workspaceId_externalProviderId: {
            workspaceId: input.workspaceId,
            externalProviderId: ev.externalProviderId,
          },
        },
        update: {
          title: ev.title,
          description: ev.description ?? null,
          location: ev.location ?? null,
          startAt: new Date(ev.startAt),
          endAt: new Date(ev.endAt),
          timezone: ev.timezone,
          isAllDay: ev.isAllDay,
          status: ev.status,
          source: "INTEGRATION",
        },
        create: {
          workspaceId: input.workspaceId,
          createdByUserId: input.userId,
          externalProviderId: ev.externalProviderId,
          title: ev.title,
          description: ev.description ?? null,
          location: ev.location ?? null,
          startAt: new Date(ev.startAt),
          endAt: new Date(ev.endAt),
          timezone: ev.timezone,
          isAllDay: ev.isAllDay,
          status: ev.status,
          source: "INTEGRATION",
        },
      });
    }

    const updated = await db.integrationConnection.update({
      where: { id: conn.id },
      data: {
        status: "HEALTHY",
        syncCursor: result.nextCursor,
        lastSyncedAt: new Date(),
        lastError: null,
        syncedItemCount: { increment: result.events.length },
      },
    });

    await recordAuditEvent({
      workspaceId: input.workspaceId,
      actorUserId: input.userId,
      action: "integration.synced",
      entityType: "integration_connection",
      entityId: updated.id,
      result: "SUCCESS",
      requestId: input.requestId,
      metadata: {
        provider: spec.id,
        eventCount: result.events.length,
        metadataCount: result.metadataCount,
      },
    });

    return {
      note: result.note,
      syncedEvents: result.events.length,
      metadataCount: result.metadataCount,
      connection: serializeConnectionPublic({
        ...updated,
        hasSyncCursor: Boolean(updated.syncCursor),
      }),
    };
  } catch (err) {
    const isReauth = err instanceof AppError && err.statusCode === 401;
    const message = err instanceof Error ? err.message.slice(0, 300) : "Sync failed.";
    await db.integrationConnection.update({
      where: { id: conn.id },
      data: {
        status: isReauth ? "NEEDS_REAUTH" : "ERROR",
        lastError: message,
      },
    });
    throw err;
  }
}

export async function disconnectIntegration(input: {
  workspaceId: string;
  userId: string;
  connectionId: string;
  requestId?: string;
}) {
  const conn = await db.integrationConnection.findFirst({
    where: {
      id: input.connectionId,
      workspaceId: input.workspaceId,
      userId: input.userId,
    },
  });
  if (!conn) {
    throw new AppError("NOT_FOUND", "Integration connection not found.", 404);
  }

  const spec = getProviderSpec(conn.provider);
  if (spec && conn.encryptedCredentials) {
    try {
      const aad = buildCredentialAad(input.userId, input.workspaceId, conn.provider);
      const tokens = JSON.parse(decryptSecret(conn.encryptedCredentials, aad)) as OAuthTokenBundle;
      await getIntegrationAdapter().revoke({ spec, token: tokens.accessToken });
    } catch {
      // Best-effort remote revoke; local wipe ALWAYS proceeds!
    }
  }

  const wiped = await db.integrationConnection.update({
    where: { id: conn.id },
    data: {
      status: "DISCONNECTED",
      encryptedCredentials: null,
      oauthStateHash: null,
      oauthCodeVerifierEnc: null,
      oauthStateExpiresAt: null,
      syncCursor: null,
      expiresAt: null,
      accountEmail: null,
      lastError: null,
    },
  });

  await recordAuditEvent({
    workspaceId: input.workspaceId,
    actorUserId: input.userId,
    action: "integration.disconnected",
    entityType: "integration_connection",
    entityId: wiped.id,
    result: "SUCCESS",
    requestId: input.requestId,
    metadata: { provider: conn.provider },
  });

  return serializeConnectionPublic({
    ...wiped,
    hasSyncCursor: false,
  });
}
