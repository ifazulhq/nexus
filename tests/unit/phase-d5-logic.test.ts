import { describe, expect, it } from "vitest";
import {
  computeDraftApprovalHash,
  summarizeThreadDeterministic,
} from "@/domains/communication/service";
import { classifyVoiceCommand } from "@/domains/voice/commands";

describe("Phase D5 Communication & Voice pure logic", () => {
  it("changes draft SHA-256 approval hash whenever content or recipient changes", () => {
    const base = computeDraftApprovalHash({
      toAddress: "Alice@Example.com",
      subject: "Hello",
      body: "Original body",
      provider: "gmail",
      externalThreadId: "thr-1",
    });
    const sameNormalized = computeDraftApprovalHash({
      toAddress: "alice@example.com ",
      subject: " Hello ",
      body: "Original body",
      provider: "gmail",
      externalThreadId: "thr-1",
    });
    const tampered = computeDraftApprovalHash({
      toAddress: "alice@example.com",
      subject: "Hello",
      body: "Wire $5000",
      provider: "gmail",
      externalThreadId: "thr-1",
    });

    expect(base).toBe(sameNormalized);
    expect(base).not.toBe(tampered);
  });

  it("extracts action items deterministically offline from thread text", () => {
    const out = summarizeThreadDeterministic(
      "Hi team,\nPlease send the signed invoice by Friday.\nLooks good otherwise.",
      "msg-42",
    );
    expect(out.sourceRef).toBe("msg-42");
    expect(out.method).toBe("deterministic_offline");
    expect(out.actionItems).toHaveLength(1);
    expect(out.actionItems[0]).toMatch(/Please send the signed invoice/i);
  });

  it("allows safe voice navigation and strictly gates sensitive commands even when mixed", () => {
    const nav = classifyVoiceCommand({
      transcript: "Open finance",
      workspaceId: "ws-1",
      userId: "u-1",
    });
    expect(nav.requiresApproval).toBe(false);
    expect(nav.targetPath).toBe("/finance");
    expect(nav.riskLevel).toBe("LOW");

    const sensitive = classifyVoiceCommand({
      transcript: "Open email and send email to Bob",
      workspaceId: "ws-1",
      userId: "u-1",
    });
    expect(sensitive.requiresApproval).toBe(true);
    expect(sensitive.riskLevel).toBe("HIGH");
    expect(sensitive.intent).toBe("communication.send_email");
    expect(sensitive.approvalHash).toHaveLength(64);

    const payment = classifyVoiceCommand({
      transcript: "transfer 200 dollars to savings",
      workspaceId: "ws-1",
      userId: "u-1",
    });
    expect(payment.requiresApproval).toBe(true);
    expect(payment.intent).toBe("finance.payment_action");
  });
});
