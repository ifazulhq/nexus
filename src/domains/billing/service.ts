import type { BillingPlan, BillingStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordAuditEvent } from "@/lib/audit";
import { getServerEnv } from "@/lib/env";
import { PLAN_CATALOG, getPlanEntitlements } from "./plans";
import { isStripeConfigured, verifyStripeWebhookSignature } from "./stripe";

export async function getOrCreateSubscription(userId: string) {
  const existing = await db.billingSubscription.findUnique({ where: { userId } });
  if (existing) return existing;
  return db.billingSubscription.create({
    data: {
      userId,
      plan: "FREE",
      status: "ACTIVE",
    },
  });
}

export async function getBillingSnapshot(userId: string) {
  const sub = await getOrCreateSubscription(userId);
  const startOfMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));

  const [sharedWorkspaces, activeWorkflows, usageAgg, storageAgg, invoices] = await Promise.all([
    db.workspace.count({ where: { ownerUserId: userId, type: "SHARED" } }),
    db.workflow.count({ where: { ownerUserId: userId, enabled: true } }),
    db.aIUsageRecord.aggregate({
      where: { userId, createdAt: { gte: startOfMonth } },
      _sum: { totalTokens: true },
    }),
    db.document.aggregate({
      where: { ownerUserId: userId },
      _sum: { sizeBytes: true },
    }),
    db.billingInvoice.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);

  const stripe = isStripeConfigured();
  const entitlements = getPlanEntitlements(sub.plan);

  return {
    subscription: {
      id: sub.id,
      plan: sub.plan,
      status: sub.status,
      currentPeriodEnd: sub.currentPeriodEnd ? sub.currentPeriodEnd.toISOString() : null,
      gracePeriodEndsAt: sub.gracePeriodEndsAt ? sub.gracePeriodEndsAt.toISOString() : null,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    },
    entitlements,
    catalog: [PLAN_CATALOG.FREE, PLAN_CATALOG.PRO],
    usage: {
      sharedWorkspaces,
      activeWorkflows,
      monthlyAiTokens: usageAgg._sum.totalTokens ?? 0,
      storageBytes: Number(storageAgg._sum.sizeBytes ?? 0),
    },
    invoices: invoices.map((inv) => ({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      amountCents: inv.amountCents,
      currency: inv.currency,
      status: inv.status,
      hostedUrl: inv.hostedUrl,
      periodStart: inv.periodStart.toISOString(),
      periodEnd: inv.periodEnd.toISOString(),
    })),
    stripe,
    policyNote:
      "NEXUS never collects or stores payment card numbers directly. Live upgrades use Stripe Checkout once STRIPE_SECRET_KEY and STRIPE_PRO_PRICE_ID are configured.",
  };
}

export async function createCheckoutIntent(userId: string, targetPlan: BillingPlan) {
  const sub = await getOrCreateSubscription(userId);
  if (targetPlan === "FREE") {
    // Self-serve downgrade back to Free cancels Pro cleanly at period end (no card action).
    const updated = await db.billingSubscription.update({
      where: { id: sub.id },
      data: {
        cancelAtPeriodEnd: sub.plan === "PRO",
        canceledAt: sub.plan === "PRO" ? new Date() : null,
        status: sub.plan === "FREE" ? "ACTIVE" : sub.status,
      },
    });
    await recordAuditEvent({
      actorUserId: userId,
      action: "billing.downgrade_requested",
      entityType: "BillingSubscription",
      entityId: updated.id,
      result: "SUCCESS",
    });
    return {
      configured: true,
      checkoutUrl: null,
      message:
        sub.plan === "PRO"
          ? "Pro cancellation scheduled for the end of your current billing period."
          : "You are already on the Free plan.",
    };
  }

  const stripe = isStripeConfigured();
  if (!stripe.checkoutConfigured) {
    return {
      configured: false,
      checkoutUrl: null,
      message:
        "Stripe is not configured in this environment (STRIPE_SECRET_KEY / STRIPE_PRO_PRICE_ID missing). No charge or fake upgrade was performed.",
    };
  }

  const env = getServerEnv();
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      mode: "subscription",
      "line_items[0][price]": env.STRIPE_PRO_PRICE_ID,
      "line_items[0][quantity]": "1",
      client_reference_id: userId,
      success_url: `${env.NEXT_PUBLIC_APP_URL}/billing?checkout=success`,
      cancel_url: `${env.NEXT_PUBLIC_APP_URL}/billing?checkout=canceled`,
    }),
  });
  if (!res.ok) {
    throw new AppError("INTERNAL_ERROR", `Stripe returned HTTP ${res.status}.`, 502);
  }
  const session = (await res.json()) as { url?: string };
  return {
    configured: true,
    checkoutUrl: session.url ?? null,
    message: session.url ? "Redirecting to Stripe Checkout." : "Stripe did not return a URL.",
  };
}

export interface StripeWebhookPayload {
  id: string;
  type: string;
  data: {
    object: {
      client_reference_id?: string | null;
      customer?: string | null;
      id?: string | null;
      status?: string | null;
      cancel_at_period_end?: boolean;
      current_period_end?: number;
      current_period_start?: number;
    };
  };
}

function mapStripeStatus(raw?: string | null): BillingStatus {
  if (raw === "trialing") return "TRIALING";
  if (raw === "past_due" || raw === "unpaid") return "PAST_DUE";
  if (raw === "canceled") return "CANCELED";
  return "ACTIVE";
}

export async function processStripeWebhook(input: {
  rawBody: string;
  signatureHeader: string | null;
  webhookSecretOverride?: string;
}) {
  const secret = input.webhookSecretOverride ?? getServerEnv().STRIPE_WEBHOOK_SECRET;
  if (!secret || secret.trim().length === 0) {
    throw new AppError("INTERNAL_ERROR", "STRIPE_WEBHOOK_SECRET is not configured.", 503);
  }

  const check = verifyStripeWebhookSignature({
    rawBody: input.rawBody,
    signatureHeader: input.signatureHeader,
    webhookSecret: secret,
  });
  if (!check.valid) {
    throw new AppError("UNAUTHORIZED", check.reason ?? "Invalid webhook signature.", 401);
  }

  const payload = JSON.parse(input.rawBody) as StripeWebhookPayload;
  if (!payload.id || !payload.type) {
    throw new AppError("VALIDATION_ERROR", "Invalid Stripe webhook payload.", 400);
  }

  // Idempotency check
  const alreadyProcessed = await db.billingWebhookEvent.findUnique({
    where: { eventId: payload.id },
  });
  if (alreadyProcessed) {
    return { duplicate: true, eventId: payload.id };
  }

  await db.billingWebhookEvent.create({
    data: {
      eventId: payload.id,
      provider: "stripe",
      eventType: payload.type,
    },
  });

  const obj = payload.data?.object ?? {};
  const userId = obj.client_reference_id ?? null;

  if (payload.type === "checkout.session.completed" && userId) {
    await db.billingSubscription.upsert({
      where: { userId },
      create: {
        userId,
        plan: "PRO",
        status: "ACTIVE",
        stripeCustomerId: obj.customer ?? null,
        stripeSubscriptionId: obj.id ?? null,
      },
      update: {
        plan: "PRO",
        status: "ACTIVE",
        stripeCustomerId: obj.customer ?? undefined,
        cancelAtPeriodEnd: false,
      },
    });
  } else if (
    (payload.type === "customer.subscription.updated" ||
      payload.type === "customer.subscription.deleted") &&
    (obj.id || obj.customer)
  ) {
    const sub = await db.billingSubscription.findFirst({
      where: obj.id
        ? { stripeSubscriptionId: obj.id }
        : { stripeCustomerId: obj.customer ?? undefined },
    });
    if (sub) {
      const nextStatus =
        payload.type === "customer.subscription.deleted" ? "CANCELED" : mapStripeStatus(obj.status);
      const graceEnd = nextStatus === "PAST_DUE" ? new Date(Date.now() + 7 * 86_400_000) : null;
      await db.billingSubscription.update({
        where: { id: sub.id },
        data: {
          plan: nextStatus === "CANCELED" ? "FREE" : sub.plan,
          status: nextStatus,
          gracePeriodEndsAt: graceEnd,
          cancelAtPeriodEnd: Boolean(obj.cancel_at_period_end),
          canceledAt: nextStatus === "CANCELED" ? new Date() : null,
          currentPeriodEnd: obj.current_period_end
            ? new Date(obj.current_period_end * 1000)
            : sub.currentPeriodEnd,
        },
      });
    }
  }

  return { duplicate: false, eventId: payload.id, eventType: payload.type };
}
