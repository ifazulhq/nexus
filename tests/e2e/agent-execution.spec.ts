import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase C1 Agent Plans, Tool Verification & Hash-Bound Approvals", () => {
  test("creates and verifies a low-risk task plan and approves a high-risk gated finance proposal", async ({
    page,
  }, testInfo) => {
    const tag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";
    const runId = `${tag}-${String(Date.now()).slice(-6)}`;
    const taskTitle = `C1 Verified Task ${runId}`;
    const merchant = `C1Vendor ${runId}`;

    await page.goto("/intelligence");
    await page.getByRole("tab", { name: /Plans & Approvals/i }).click();
    await expect(page.getByText(/Create structured execution plan/i)).toBeVisible();

    // 1. Low-risk plan: create without auto-run, inspect, then execute & verify
    await page.getByLabel("Goal or action request").fill(`Create a task called ${taskTitle}`);
    await page.getByRole("button", { name: "Create plan" }).click();
    await expect(page.getByText(/Structured plan created/i)).toBeVisible();
    await expect(page.getByRole("button", { name: "Run plan" })).toBeVisible();

    await page.getByRole("button", { name: "Run plan" }).click();
    await expect(page.getByText("VERIFIED").first()).toBeVisible();
    await expect(
      page.getByText(new RegExp(`Confirmed persisted task.*${taskTitle}`)),
    ).toBeVisible();

    // 2. High-risk gated finance proposal: must stay AWAITING_APPROVAL until exact hash approval
    await page.getByText(/Propose gated finance entry/i).click();
    await page.getByLabel("Amount").fill("14.25");
    await page.getByLabel("Currency").fill("USD");
    await page.getByLabel("Merchant").fill(merchant);
    await page.getByRole("button", { name: "Propose gated entry" }).click();
    await expect(page.getByText(/awaiting|review and approve exact hash/i).first()).toBeVisible();
    await expect(page.getByText(/Approval required · PENDING/i)).toBeVisible();

    await page.getByRole("button", { name: "Approve exact action" }).click();
    await expect(page.getByText(/Approved action executed and verified/i)).toBeVisible();
    await expect(page.getByText(/Approval required · APPROVED/i)).toBeVisible();

    // Confirm real task persisted in /tasks
    await page.goto("/tasks");
    await expect(page.getByText(taskTitle)).toBeVisible();

    // Zero horizontal overflow on desktop & mobile
    await page.goto("/intelligence");
    await page.getByRole("tab", { name: /Plans & Approvals/i }).click();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
