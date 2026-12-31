import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase D1 Family & Shared Spaces", () => {
  test("creates a shared workspace, issues and revokes an invitation, and displays live activity feed", async ({
    page,
  }, testInfo) => {
    const tag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";
    const runId = `${tag}-${String(Date.now()).slice(-6)}`;
    const wsName = `Family Space ${runId}`;
    const inviteEmail = `invite-${runId}@example.test`;

    await page.goto("/workspaces");
    await expect(page.getByRole("heading", { name: /^Workspaces$/i })).toBeVisible();

    await page.getByRole("button", { name: "New shared workspace" }).click();
    await page.getByLabel("Workspace name").fill(wsName);
    await page.getByRole("button", { name: "Create workspace" }).click();

    await expect(page.getByText(new RegExp(`Manage shared space: ${wsName}`))).toBeVisible();
    await expect(page.getByText(/Live feed|Connecting/i)).toBeVisible();

    // Send invite -> one-time token shown -> revoke cleanly
    await page.getByPlaceholder("member@example.com").fill(inviteEmail);
    await page.getByRole("button", { name: "Send invite" }).click();
    await expect(page.getByText(/One-time invite token/i)).toBeVisible();
    await expect(page.getByText(inviteEmail)).toBeVisible();

    await page.getByRole("button", { name: `Revoke invite ${inviteEmail}` }).click();
    await expect(page.getByText(/Invitation revoked/i)).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
