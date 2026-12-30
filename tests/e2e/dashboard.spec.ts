import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase A6 Customizable Home Dashboard", () => {
  test("renders live widgets & briefing, persists layout customization across reload, and resets cleanly", async ({
    page,
  }) => {
    await page.goto("/overview");

    await expect(page.getByRole("heading", { name: /Good day,/i })).toBeVisible();
    await expect(page.getByText("Daily briefing", { exact: true })).toBeVisible();
    await expect(page.getByText("Recent notes", { exact: true })).toBeVisible();

    // Customize dashboard: hide Recent notes and resize Agenda & next event
    await page.getByRole("button", { name: "Customize dashboard" }).click();
    await expect(page.getByRole("heading", { name: "Customize dashboard" })).toBeVisible();

    await page.getByRole("switch", { name: "Show Recent notes" }).click();
    await page.getByRole("button", { name: "Resize Agenda & next event" }).click();
    await page.getByRole("button", { name: "Save layout" }).click();

    await expect(page.getByRole("heading", { name: "Customize dashboard" })).toBeHidden();
    await expect(page.getByText("Saved desktop dashboard layout.")).toBeVisible();
    await expect(page.getByText("Recent notes", { exact: true })).toBeHidden();

    // Reload and confirm persisted layout
    await page.reload();
    await expect(page.getByText("Daily briefing", { exact: true })).toBeVisible();
    await expect(page.getByText("Recent notes", { exact: true })).toBeHidden();

    // Reset back to default so repeated runs and other viewports start clean
    await page.getByRole("button", { name: "Customize dashboard" }).click();
    await page.getByRole("button", { name: "Reset default" }).click();
    await expect(page.getByText("Dashboard layout reset to default.")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText("Recent notes", { exact: true })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
