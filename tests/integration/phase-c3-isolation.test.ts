import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import {
  setTestIntegrationAdapterOverride,
  type IntegrationAdapter,
} from "@/domains/integrations/adapters";
import {
  completeOAuthCallback,
  disconnectIntegration,
  listIntegrations,
  startOAuthConnection,
  syncIntegrationConnection,
} from "@/domains/integrations/service";

describe("Phase C3 Integrations encryption, cursor dedupe, revocation & cross-tenant isolation", () => {
  const suffix = randomUUID().slice(0, 8);
  let userAId = "";
  let userBId = "";
  let wsAId = "";
  let wsBId = "";

  const prevEncKey = process.env.ENCRYPTION_KEY;
  const prevGoogleId = process.env.GOOGLE_INTEGRATION_CLIENT_ID;
  const prevGoogleSecret = process.env.GOOGLE_INTEGRATION_CLIENT_SECRET;

  let syncCalls = 0;
  let revokedToken: string | null = null;

  const mockAdapter: IntegrationAdapter = {
    buildAuthorizationUrl({ redirectUri, state, codeChallenge }) {
      return `https://accounts.example.test/auth?state=${encodeURIComponent(state)}&cc=${encodeURIComponent(codeChallenge)}&ru=${encodeURIComponent(redirectUri)}`;
    },
    async exchangeCode() {
      return {
        accessToken: "ya29.super-secret-access-token",
        refreshToken: "1//super-secret-refresh-token",
        tokenType: "Bearer",
        expiresAtIso: new Date(Date.now() + 3600_000).toISOString(),
        accountEmail: "alpha@example.test",
      };
    },
    async refreshToken() {
      return {
        accessToken: "ya29.refreshed-token",
        refreshToken: "1//super-secret-refresh-token",
        tokenType: "Bearer",
        expiresAtIso: new Date(Date.now() + 3600_000).toISOString(),
      };
    },
    async sync({ cursor }) {
      syncCalls += 1;
      return {
        nextCursor: `cursor-v${syncCalls}`,
        metadataCount: 1,
        note: `Mock sync #${syncCalls} (from cursor ${cursor ?? "initial"})`,
        events: [
          {
            externalProviderId: `gcal:shared-ev-${suffix}`,
            title: syncCalls === 1 ? "Initial Sync Meeting" : "Updated Sync Meeting",
            startAt: "2026-12-31T14:00:00.000Z",
            endAt: "2026-12-31T15:00:00.000Z",
            timezone: "UTC",
            isAllDay: false,
            status: "CONFIRMED",
          },
        ],
      };
    },
    async revoke({ token }) {
      revokedToken = token;
    },
  };

  beforeAll(async () => {
    process.env.ENCRYPTION_KEY = randomBytes(32).toString("base64");
    process.env.GOOGLE_INTEGRATION_CLIENT_ID = "test-google-client-id";
    process.env.GOOGLE_INTEGRATION_CLIENT_SECRET = "test-google-client-secret";
    setTestIntegrationAdapterOverride(mockAdapter);

    const [uA, uB] = await Promise.all([
      db.user.create({ data: { email: `c3-a-${suffix}@test.local`, name: "C3 Alpha" } }),
      db.user.create({ data: { email: `c3-b-${suffix}@test.local`, name: "C3 Beta" } }),
    ]);
    userAId = uA.id;
    userBId = uB.id;
    await ensureUserBootstrapped({ userId: userAId, name: uA.name, email: uA.email });
    await ensureUserBootstrapped({ userId: userBId, name: uB.name, email: uB.email });

    const [pA, pB] = await Promise.all([
      db.workspace.findFirstOrThrow({ where: { ownerUserId: userAId, type: "PERSONAL" } }),
      db.workspace.findFirstOrThrow({ where: { ownerUserId: userBId, type: "PERSONAL" } }),
    ]);
    wsAId = pA.id;
    wsBId = pB.id;
  });

  afterAll(async () => {
    setTestIntegrationAdapterOverride(null);
    process.env.ENCRYPTION_KEY = prevEncKey;
    process.env.GOOGLE_INTEGRATION_CLIENT_ID = prevGoogleId;
    process.env.GOOGLE_INTEGRATION_CLIENT_SECRET = prevGoogleSecret;
    const ids = [userAId, userBId].filter(Boolean);
    if (ids.length > 0) {
      await db.auditLog.deleteMany({ where: { actorUserId: { in: ids } } });
      await db.activityEvent.deleteMany({ where: { actorUserId: { in: ids } } });
      await db.workspace.deleteMany({ where: { ownerUserId: { in: ids } } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
    }
    await db.$disconnect();
  });

  it("encrypts OAuth tokens at rest, hides them from API responses, deduplicates sync, and wipes on disconnect", async () => {
    const started = await startOAuthConnection({
      workspaceId: wsAId,
      userId: userAId,
      providerId: "google_calendar",
    });
    const state = new URL(started.authorizationUrl).searchParams.get("state")!;

    // Wrong state rejected
    await expect(
      completeOAuthCallback({
        workspaceId: wsAId,
        userId: userAId,
        providerId: "google_calendar",
        code: "bad-code",
        state: "wrong-state",
      }),
    ).rejects.toThrow(/Invalid OAuth state/i);

    // Valid callback encrypts credentials at rest (never plaintext!)
    const connected = await completeOAuthCallback({
      workspaceId: wsAId,
      userId: userAId,
      providerId: "google_calendar",
      code: "auth-code-123",
      state,
    });
    expect(connected.status).toBe("CONNECTED");

    const rawRow = await db.integrationConnection.findUniqueOrThrow({
      where: { id: connected.id },
    });
    expect(rawRow.encryptedCredentials?.startsWith("v1:")).toBe(true);
    expect(rawRow.encryptedCredentials).not.toContain("ya29.super-secret-access-token");
    expect(rawRow.encryptedCredentials).not.toContain("1//super-secret-refresh-token");
    expect(rawRow.oauthStateHash).toBeNull();
    expect(rawRow.oauthCodeVerifierEnc).toBeNull();

    // listIntegrations never leaks secrets
    const listed = await listIntegrations(wsAId, userAId);
    expect(JSON.stringify(listed)).not.toContain("ya29.super-secret-access-token");
    expect(JSON.stringify(listed)).not.toContain("encryptedCredentials");

    // Cross-tenant isolation: User B cannot sync or disconnect User A's connection
    await expect(
      syncIntegrationConnection({
        workspaceId: wsBId,
        userId: userBId,
        connectionId: connected.id,
      }),
    ).rejects.toThrow(/not found/i);
    await expect(
      disconnectIntegration({ workspaceId: wsBId, userId: userBId, connectionId: connected.id }),
    ).rejects.toThrow(/not found/i);

    // First sync creates 1 event; second incremental sync updates in place without duplication!
    const sync1 = await syncIntegrationConnection({
      workspaceId: wsAId,
      userId: userAId,
      connectionId: connected.id,
    });
    expect(sync1.connection.status).toBe("HEALTHY");

    const sync2 = await syncIntegrationConnection({
      workspaceId: wsAId,
      userId: userAId,
      connectionId: connected.id,
    });
    expect(sync2.connection.hasSyncCursor).toBe(true);

    const events = await db.calendarEvent.findMany({
      where: { workspaceId: wsAId, externalProviderId: `gcal:shared-ev-${suffix}` },
    });
    expect(events).toHaveLength(1);
    expect(events[0]?.title).toBe("Updated Sync Meeting");
    expect(events[0]?.source).toBe("INTEGRATION");

    // Disconnect revokes token & wipes encrypted credentials + cursor
    const disconnected = await disconnectIntegration({
      workspaceId: wsAId,
      userId: userAId,
      connectionId: connected.id,
    });
    expect(disconnected.status).toBe("DISCONNECTED");
    expect(revokedToken).toBe("ya29.super-secret-access-token");

    const afterWipe = await db.integrationConnection.findUniqueOrThrow({
      where: { id: connected.id },
    });
    expect(afterWipe.encryptedCredentials).toBeNull();
    expect(afterWipe.syncCursor).toBeNull();
  });

  it("refuses unconfigured/unimplemented providers honestly", async () => {
    await expect(
      startOAuthConnection({
        workspaceId: wsAId,
        userId: userAId,
        providerId: "dropbox",
      }),
    ).rejects.toThrow(/not implemented/i);
  });
});
