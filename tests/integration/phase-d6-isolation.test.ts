import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import {
  getProtectSnapshot,
  revokeUserSession,
  runSecurityAnalysis,
} from "@/domains/protect/service";
import {
  createCheckoutIntent,
  getBillingSnapshot,
  processStripeWebhook,
} from "@/domains/billing/service";
import { buildStripeSignatureForTest } from "@/domains/billing/stripe";
import { assertOpsAdmin, getOpsAdminSnapshot, toggleFeatureFlag } from "@/domains/admin/service";

describe("Phase D6 Protect isolation, Billing idempotency & Ops Admin privacy boundary", () => {
  const suffix = randomUUID().slice(0, 8);
  let userAId = "";
  let userBId = "";
  let wsAId = "";
  let wsBId = "";
  let sessionAId = "";

  beforeAll(async () => {
    const [uA, uB] = await Promise.all([
      db.user.create({ data: { email: `d6-a-${suffix}@test.local`, name: "D6 Alpha" } }),
      db.user.create({ data: { email: `d6-b-${suffix}@test.local`, name: "D6 Beta" } }),
    ]);
    userAId = uA.id;
    userBId = uB.id;
    const bootA = await ensureUserBootstrapped({ userId: userAId, name: uA.name, email: uA.email });
    const bootB = await ensureUserBootstrapped({ userId: userBId, name: uB.name, email: uB.email });
    wsAId = bootA.personalWorkspaceId;
    wsBId = bootB.personalWorkspaceId;

    sessionAId = (
      await db.session.create({
        data: {
          userId: userAId,
          token: `tok-d6-${suffix}`,
          expiresAt: new Date(Date.now() + 86_400_000),
          userAgent: "TestBrowser/1.0",
        },
      })
    ).id;
  });

  afterAll(async () => {
    await db.billingWebhookEvent.deleteMany({
      where: { eventId: { startsWith: `evt_d6_${suffix}` } },
    });
    const ids = [userAId, userBId].filter(Boolean);
    if (ids.length > 0) {
      await db.workspace.deleteMany({ where: { ownerUserId: { in: ids } } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
    }
    await db.$disconnect();
  });

  it("isolates security analyses and prevents cross-user session revocation", async () => {
    await runSecurityAnalysis(wsAId, userAId, {
      targetType: "url",
      targetValue: "http://paypa1-verify.zip/login",
    });

    const bSnap = await getProtectSnapshot(wsBId, userBId);
    expect(bSnap.analyses).toHaveLength(0);
    await expect(revokeUserSession(userBId, sessionAId, wsBId)).rejects.toThrow(/not found/i);

    const revoked = await revokeUserSession(userAId, sessionAId, wsAId);
    expect(revoked.revoked).toBe(true);
  });

  it("processes signed Stripe webhooks idempotently and refuses fake upgrades", async () => {
    const before = await getBillingSnapshot(userAId);
    expect(before.subscription.plan).toBe("FREE");

    const unconfigured = await createCheckoutIntent(userAId, "PRO");
    expect(unconfigured.configured).toBe(false);
    expect(unconfigured.checkoutUrl).toBeNull();

    const secret = "whsec_integration_test_key";
    const eventPayload = JSON.stringify({
      id: `evt_d6_${suffix}_1`,
      type: "checkout.session.completed",
      data: {
        object: {
          client_reference_id: userAId,
          customer: `cus_d6_${suffix}`,
          id: `sub_d6_${suffix}`,
        },
      },
    });
    const sig = buildStripeSignatureForTest(eventPayload, secret, Math.floor(Date.now() / 1000));

    const first = await processStripeWebhook({
      rawBody: eventPayload,
      signatureHeader: sig,
      webhookSecretOverride: secret,
    });
    expect(first.duplicate).toBe(false);

    const after = await getBillingSnapshot(userAId);
    expect(after.subscription.plan).toBe("PRO");

    // Replay returns duplicate: true idempotently
    const replay = await processStripeWebhook({
      rawBody: eventPayload,
      signatureHeader: sig,
      webhookSecretOverride: secret,
    });
    expect(replay.duplicate).toBe(true);
  });

  it("keeps Ops Admin fail-closed and exposes operational metadata only", async () => {
    expect(() => assertOpsAdmin("random@example.com")).toThrow(/OPS_ADMIN_EMAILS/i);

    const snap = await getOpsAdminSnapshot();
    expect(snap.privacyBoundary).toMatch(/never exposes private user/i);
    expect(snap.flags.some((f) => f.key === "maintenance_mode")).toBe(true);
    expect(snap).not.toHaveProperty("notes");
    expect(snap).not.toHaveProperty("transactions");

    const toggled = await toggleFeatureFlag(userAId, "maintenance_mode", true);
    expect(toggled.enabled).toBe(true);
    await toggleFeatureFlag(userAId, "maintenance_mode", false);
  });
});
