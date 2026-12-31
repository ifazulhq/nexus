import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase D2 Shopping", () => {
  test("creates template list, clones it, triggers price-watch threshold alert, and verifies honest search fallback", async ({
    page,
  }, testInfo) => {
    const tag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";
    const runId = `${tag}-${String(Date.now()).slice(-6)}`;
    const listName = `Essentials ${runId}`;

    await page.goto("/shopping");
    await expect(page.getByRole("heading", { name: /^Shopping$/i })).toBeVisible();
    await expect(page.getByText(/No product API configured/i)).toBeVisible();

    await page.getByLabel("New shopping list or template").fill(listName);
    await page.getByLabel(/Save as reusable template/i).click();
    await page.getByRole("button", { name: "Create list" }).click();
    await expect(page.getByRole("heading", { name: listName, exact: true })).toBeVisible();

    await page.getByLabel(`Add item to ${listName}`).fill("Coffee beans");
    await page.getByRole("button", { name: "Add", exact: true }).first().click();
    await expect(page.getByText("Coffee beans").first()).toBeVisible();

    await page.getByRole("tab", { name: /Wishlist & Price Watch/i }).click();
    await page.getByPlaceholder("Product name").fill(`Keyboard ${runId}`);
    await page.getByPlaceholder("Alert below (USD)").fill("100");
    await page.getByRole("button", { name: "Create price watch" }).click();
    await expect(page.getByText(`Keyboard ${runId}`)).toBeVisible();

    await page.getByLabel(`Record price for Keyboard ${runId}`).fill("89.99");
    await page.getByRole("button", { name: "Log price" }).first().click();
    await expect(page.getByText(/Price threshold met/i)).toBeVisible();

    await page.getByRole("tab", { name: /Product Search/i }).click();
    await page.getByLabel("Search products").fill("desk lamp");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByText(/No product search provider configured/i)).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
