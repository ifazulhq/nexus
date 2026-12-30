import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase B1 Finance Core", () => {
  test("records transactions, tracks budget, imports & rolls back CSV, and keeps responsive layout", async ({
    page,
  }, testInfo) => {
    const tag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";
    const merchant = `Pearl Market (${tag})`;
    const budgetName = `Food Cap (${tag})`;

    await page.goto("/finance");
    await expect(page.getByRole("heading", { name: /^Finance$/i })).toBeVisible();
    await expect(page.getByText(/not synced with a bank/i)).toBeVisible();

    // 1. Add transaction via dialog
    await page.getByRole("button", { name: "Add transaction" }).first().click();
    await page.getByLabel("Amount").fill("42.50");
    await page.getByLabel("Merchant / payee").fill(merchant);
    await page.getByRole("button", { name: "Save transaction" }).click();
    await expect(page.getByText(merchant)).toBeVisible();

    // Reload and verify persistence
    await page.reload();
    await expect(page.getByText(merchant)).toBeVisible();

    // 2. Budgets tab
    await page.getByRole("tab", { name: /Budgets/i }).click();
    await page.getByLabel("Budget name").fill(budgetName);
    await page.getByLabel("Limit amount").fill("50.00");
    await page.getByRole("button", { name: "Save budget" }).click();
    await expect(page.getByRole("heading", { name: budgetName })).toBeVisible();
    await expect(page.getByText(/budget alert/i)).toBeVisible();

    // 3. Subscriptions disclaimer
    await page.getByRole("tab", { name: /Subscriptions/i }).click();
    await expect(page.getByText(/Manual status tracking only/i)).toBeVisible();

    // 4. CSV import preview (with duplicate), commit, and rollback
    await page.getByRole("tab", { name: /Import CSV/i }).click();
    const csvSample = [
      "date,amount,merchant,description",
      `2026-12-22,-12.00,CSV Cafe ${tag},Coffee`,
      `2026-12-22,-12.00,CSV Cafe ${tag},Coffee`,
    ].join("\n");
    await page.getByLabel("Or paste CSV rows").fill(csvSample);
    await page.getByRole("button", { name: "Preview CSV" }).click();
    await expect(page.getByText("1 ready")).toBeVisible();
    await expect(page.getByText("1 duplicates")).toBeVisible();

    await page.getByRole("button", { name: "Commit import" }).click();
    await expect(page.getByText(/Imported 1 transaction\(s\); skipped 1\./i)).toBeVisible();

    // Roll back the imported batch
    await page.getByRole("button", { name: "Rollback" }).first().click();
    await page.getByRole("button", { name: "Roll back batch" }).click();
    await expect(page.getByText(/Rolled back/i)).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
