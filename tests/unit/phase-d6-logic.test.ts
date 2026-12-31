import { describe, expect, it } from "vitest";
import { analyzeUrlOrMessage } from "@/domains/protect/heuristics";
import {
  buildStripeSignatureForTest,
  verifyStripeWebhookSignature,
} from "@/domains/billing/stripe";

describe("Phase D6 Protect heuristics & Stripe webhook signatures", () => {
  it("flags raw IP, userinfo, punycode, and brand impersonation URLs with evidence", () => {
    const impersonation = analyzeUrlOrMessage("url", "http://paypa1-secure.zip/login");
    expect(impersonation.riskLevel).toBe("HIGH");
    expect(impersonation.indicators.some((i) => i.code === "BRAND_IMPERSONATION")).toBe(true);
    expect(impersonation.indicators.some((i) => i.code === "UNENCRYPTED_HTTP")).toBe(true);

    const ipAndUserinfo = analyzeUrlOrMessage("url", "http://bank@192.168.1.10/verify");
    expect(ipAndUserinfo.riskLevel).toBe("HIGH");
    expect(ipAndUserinfo.indicators.some((i) => i.code === "RAW_IP_HOST")).toBe(true);
    expect(ipAndUserinfo.indicators.some((i) => i.code === "USERINFO_OBFUSCATION")).toBe(true);

    const puny = analyzeUrlOrMessage("url", "https://xn--pypal-4ve.com/");
    expect(puny.indicators.some((i) => i.code === "PUNYCODE_HOMOGRAPH")).toBe(true);
  });

  it("flags urgent credential phishing text and avoids guaranteeing safety on clean URLs", () => {
    const msg = analyzeUrlOrMessage(
      "message",
      "URGENT: account suspended! Please verify your password and OTP immediately.",
    );
    expect(msg.riskLevel).toBe("HIGH");
    expect(msg.indicators.some((i) => i.code === "CREDENTIAL_REQUEST")).toBe(true);

    const clean = analyzeUrlOrMessage("url", "https://example.org/docs");
    expect(clean.riskLevel).toBe("LOW");
    expect(clean.guidance).toMatch(/does NOT guarantee/i);
  });

  it("validates Stripe HMAC-SHA256 webhook signatures and rejects tamper/replay", () => {
    const secret = "whsec_test_secret_12345";
    const body = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
    const now = 1_700_000_000;
    const validSig = buildStripeSignatureForTest(body, secret, now);

    expect(
      verifyStripeWebhookSignature({
        rawBody: body,
        signatureHeader: validSig,
        webhookSecret: secret,
        nowSeconds: now + 30,
      }).valid,
    ).toBe(true);

    // Tampered body fails
    expect(
      verifyStripeWebhookSignature({
        rawBody: body + " ",
        signatureHeader: validSig,
        webhookSecret: secret,
        nowSeconds: now + 30,
      }).valid,
    ).toBe(false);

    // Expired timestamp fails (> 300s)
    expect(
      verifyStripeWebhookSignature({
        rawBody: body,
        signatureHeader: validSig,
        webhookSecret: secret,
        nowSeconds: now + 600,
      }).valid,
    ).toBe(false);
  });
});
