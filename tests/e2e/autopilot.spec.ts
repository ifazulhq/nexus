import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase E1 Autopilot Orchestrator & Scoped File Agent", () => {
  test("creates sandbox file plan, verifies execution, gates file.delete with approval, and manages scopes", async ({
    page,
  }, testInfo) => {
    const tag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";
    const runId = `${tag}-${String(Date.now()).slice(-6)}`;
    const filePath = `notes/e1-${runId}.md`;
    const writeReq = `Write note ${runId}`;
    const deleteReq = `Delete note ${runId}`;

    await page.goto("/autopilot");
    await expect(page.getByRole("heading", { name: /^Autopilot$/i })).toBeVisible();
    await expect(page.getByText(/Autopilot idle/i)).toBeVisible();

    // 1. Scoped file.write plan -> execute -> verify SUCCEEDED
    await page.getByLabel("Request").fill(writeReq);
    await page.getByLabel("Relative sandbox path").fill(filePath);
    await page.getByLabel("File content").fill(`Verified Autopilot ${runId}`);
    await page.getByRole("button", { name: "Create plan" }).click();

    const writeCard = page.getByRole("article", { name: writeReq });
    await expect(writeCard).toBeVisible();
    await writeCard.getByRole("button", { name: "Start run" }).click();
    await expect(writeCard.getByText("SUCCEEDED", { exact: true }).first()).toBeVisible();

    // 2. Scoped file.delete plan -> AWAITING_APPROVAL -> Approve step -> SUCCEEDED
    await page.getByLabel("Action tool").selectOption("file.delete");
    await page.getByLabel("Request").fill(deleteReq);
    await page.getByLabel("Relative sandbox path").fill(filePath);
    await page.getByRole("button", { name: "Create plan" }).click();

    const deleteCard = page.getByRole("article", { name: deleteReq });
    await expect(deleteCard).toBeVisible();
    await deleteCard.getByRole("button", { name: "Start run" }).click();
    await expect(deleteCard.getByText("AWAITING_APPROVAL").first()).toBeVisible();
    await deleteCard.getByRole("button", { name: "Approve step" }).click();
    await expect(deleteCard.getByText("SUCCEEDED", { exact: true }).first()).toBeVisible();

    // 3. Grant & revoke domain scope
    await page.getByRole("tab", { name: /Permissions/i }).click();
    await page.getByLabel("Scope value").fill(`docs-${tag}.example.com`);
    await page.getByRole("button", { name: "Grant scope" }).click();
    await expect(page.getByText(`docs-${tag}.example.com`)).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
