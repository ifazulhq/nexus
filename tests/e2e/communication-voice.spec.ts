import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase D5 Communication Manager & Voice", () => {
  test("creates approval-gated draft without fake send, summarizes thread, and gates sensitive voice command", async ({
    page,
  }, testInfo) => {
    const tag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";
    const runId = `${tag}-${String(Date.now()).slice(-6)}`;
    const subject = `Status ${runId}`;

    // 1. Communication
    await page.goto("/communication");
    await expect(page.getByRole("heading", { name: /^Communication$/i })).toBeVisible();

    await page.getByLabel("Recipient email").fill("partner@example.com");
    await page.getByLabel("Subject", { exact: true }).fill(subject);
    await page.getByLabel("Body", { exact: true }).fill("Please confirm next steps.");
    await page.getByRole("button", { name: "Save draft" }).click();

    const draftCard = page.getByRole("article", { name: subject });
    await expect(draftCard).toBeVisible();
    await expect(draftCard.getByText("PENDING_APPROVAL")).toBeVisible();
    await draftCard.getByRole("checkbox").click();
    await draftCard.getByRole("button", { name: /Approve & Send/i }).click();
    await expect(draftCard.getByText("SEND_BLOCKED_SCOPE")).toBeVisible();

    await page.getByRole("tab", { name: /Search & Summarize/i }).click();
    await page
      .getByLabel("Thread text")
      .fill("Hi team,\nPlease share the Q1 report by Tuesday.\nThanks!");
    await page.getByRole("button", { name: "Summarize thread" }).click();
    await expect(page.getByText(/Please share the Q1 report/i).first()).toBeVisible();

    const commOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(commOverflow).toBe(false);

    // 2. Voice
    await page.goto("/voice");
    await expect(page.getByRole("heading", { name: /^Voice$/i })).toBeVisible();
    await expect(page.getByText(/Idle — microphone off/i)).toBeVisible();
    await expect(page.getByText(/browser vendor's speech service/i)).toBeVisible();

    await page.getByLabel("Voice transcript fallback").fill(`open finance`);
    await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes("/api/voice/transcripts") && res.request().method() === "POST",
      ),
      page.getByRole("button", { name: "Process command" }).click(),
    ]);
    await expect(page.getByRole("link", { name: /Open \/finance/i }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Process command" })).toBeEnabled();

    const sensitiveCmd = `send email to Alex ${runId}`;
    await page.getByLabel("Voice transcript fallback").fill(sensitiveCmd);
    await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes("/api/voice/transcripts") && res.request().method() === "POST",
      ),
      page.getByRole("button", { name: "Process command" }).click(),
    ]);

    const voiceCard = page.getByRole("article", { name: sensitiveCmd });
    await expect(voiceCard.getByText("AWAITING_APPROVAL")).toBeVisible();
    await voiceCard.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(voiceCard.getByText("CONFIRMED")).toBeVisible();
    await voiceCard.getByRole("button", { name: /Delete/i }).click();
    await expect(voiceCard).toHaveCount(0);

    const voiceOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(voiceOverflow).toBe(false);
  });
});
