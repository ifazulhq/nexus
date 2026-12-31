import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase C2 Actions, Workflows & Worker Status", () => {
  test("creates a versioned workflow, runs it inline, inspects steps, and views background job queue", async ({
    page,
  }, testInfo) => {
    const tag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";
    const runId = `${tag}-${String(Date.now()).slice(-6)}`;
    const wfName = `Digest Workflow ${runId}`;
    const taskTitle = `WF Created Task ${runId}`;

    await page.goto("/actions");
    await expect(page.getByRole("heading", { name: /Actions & Workflows/i })).toBeVisible();
    await expect(page.getByText(/Worker (online|offline)/i)).toBeVisible();

    await page.getByLabel("Workflow name").fill(wfName);
    await page.getByRole("button", { name: "Add step" }).click();
    await page.getByLabel("Title / headline").fill(taskTitle);
    await page.getByRole("button", { name: "Save workflow" }).click();
    await expect(page.getByText(new RegExp(`Workflow "${wfName}" saved \\(v1\\)`))).toBeVisible();

    const wfCard = page.getByRole("heading", { name: wfName }).locator("xpath=../../..");
    await wfCard.getByRole("button", { name: "Run inline" }).click();
    await expect(page.getByText(/run finished: SUCCEEDED/i)).toBeVisible();
    await expect(page.getByText("SUCCEEDED").first()).toBeVisible();

    // Confirm real task persisted on /tasks
    await page.goto("/tasks");
    await expect(page.getByText(taskTitle)).toBeVisible();

    // Check Background Jobs tab & mobile overflow
    await page.goto("/actions");
    await page.getByRole("tab", { name: /Background Jobs/i }).click();
    await expect(page.getByText(/Queue summary & manual dispatch/i)).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
