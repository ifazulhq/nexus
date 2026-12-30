import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase B3 Universal Search & Command Palette", () => {
  test("finds created task via Ctrl+K palette and /search page with highlight and type filters", async ({
    page,
  }, testInfo) => {
    const tag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";
    const beacon = `SearchBeacon${tag}${Date.now()}`;

    // Create a real persisted task first
    await page.goto("/tasks");
    await page.getByLabel("Quick add task").fill(`Review ${beacon}`);
    await page.getByRole("button", { name: "Add task" }).click();
    await expect(page.getByText(`Review ${beacon}`)).toBeVisible();

    // Open Command Palette via Ctrl+K keyboard shortcut
    await page.keyboard.press("Control+k");
    const paletteInput = page.getByLabel("Command palette search");
    await expect(paletteInput).toBeVisible();
    await paletteInput.fill(beacon);
    await expect(page.getByRole("option", { name: new RegExp(beacon) }).first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(paletteInput).toBeHidden();

    // Visit dedicated /search page and test highlighting + type filter empty state
    await page.goto(`/search?q=${encodeURIComponent(beacon)}`);
    await expect(page.getByRole("heading", { name: /Universal Search/i })).toBeVisible();
    await expect(page.locator("mark", { hasText: beacon }).first()).toBeVisible();

    await page.getByRole("button", { name: "Document", exact: true }).click();
    await expect(page.getByText(/No matching results/i)).toBeVisible();

    await page.getByRole("button", { name: "Clear types" }).click();
    await expect(page.locator("mark", { hasText: beacon }).first()).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
