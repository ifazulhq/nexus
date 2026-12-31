import { createHmac, timingSafeEqual } from "node:crypto";
import { getServerEnv, isNonPlaceholderSecret } from "@/lib/env";

const DEFAULT_TOLERANCE_SECONDS = 300; // 5 minutes

export function isStripeConfigured(): {
  checkoutConfigured: boolean;
  webhookConfigured: boolean;
} {
  const env = getServerEnv();
  return {
    checkoutConfigured:
      isNonPlaceholderSecret(env.STRIPE_SECRET_KEY) &&
      isNonPlaceholderSecret(env.STRIPE_PRO_PRICE_ID),
    webhookConfigured: isNonPlaceholderSecret(env.STRIPE_WEBHOOK_SECRET),
  };
}

/**
 * Verifies Stripe's `Stripe-Signature` header (`t=<ts>,v1=<hex>`) using HMAC-SHA256
 * with constant-time comparison and replay-window tolerance.
 */
export function verifyStripeWebhookSignature(input: {
  rawBody: string;
  signatureHeader: string | null;
  webhookSecret: string;
  nowSeconds?: number;
  toleranceSeconds?: number;
}): { valid: boolean; reason?: string } {
  if (!input.signatureHeader) {
    return { valid: false, reason: "Missing Stripe-Signature header." };
  }

  const parts = input.signatureHeader.split(",").map((p) => p.trim());
  let timestamp: string | null = null;
  const v1Sigs: string[] = [];

  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx);
    const val = part.slice(idx + 1);
    if (key === "t") timestamp = val;
    if (key === "v1") v1Sigs.push(val);
  }

  if (!timestamp || v1Sigs.length === 0) {
    return { valid: false, reason: "Malformed Stripe-Signature header." };
  }

  const tsNum = Number.parseInt(timestamp, 10);
  if (!Number.isFinite(tsNum)) {
    return { valid: false, reason: "Invalid signature timestamp." };
  }

  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  const tolerance = input.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
  if (Math.abs(now - tsNum) > tolerance) {
    return { valid: false, reason: "Webhook timestamp outside tolerance window." };
  }

  const expectedHex = createHmac("sha256", input.webhookSecret)
    .update(`${timestamp}.${input.rawBody}`, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "utf8");

  for (const candidate of v1Sigs) {
    const candBuf = Buffer.from(candidate, "utf8");
    if (candBuf.length === expectedBuf.length && timingSafeEqual(candBuf, expectedBuf)) {
      return { valid: true };
    }
  }

  return { valid: false, reason: "Signature mismatch." };
}

export function buildStripeSignatureForTest(
  rawBody: string,
  webhookSecret: string,
  timestampSeconds: number,
): string {
  const sig = createHmac("sha256", webhookSecret)
    .update(`${timestampSeconds}.${rawBody}`, "utf8")
    .digest("hex");
  return `t=${timestampSeconds},v1=${sig}`;
}
