import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase B5 Analytics, Export & Privacy Controls", () => {
  test("renders live analytics with accessible table and manages consents/exports in Settings", async ({
    page,
  }) => {
    // 1. Analytics
    await page.goto("/analytics");
    await expect(page.getByRole("heading", { name: /^Analytics$/i })).toBeVisible();
    await expect(page.getByText(/eligible tasks/i)).toBeVisible();

    await page.getByRole("button", { name: "7 days" }).click();
    await expect(page.getByRole("img", { name: /Bar chart comparing daily tasks/i })).toBeVisible();
    await page.getByText("View paired data table").click();
    await expect(page.getByRole("columnheader", { name: "Created" })).toBeVisible();

    const analyticsOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(analyticsOverflow).toBe(false);

    // 2. Settings -> Privacy & Export
    await page.goto("/settings");
    await page.getByRole("tab", { name: /Privacy & Export/i }).click();
    await expect(page.getByRole("link", { name: /Download full JSON export/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /Download summary CSV/i })).toBeVisible();
    await expect(page.getByText(/Your audit log \(redacted\)/i)).toBeVisible();

    // Toggle consent switch and verify persistence across reload
    const consentSwitch = page.getByRole("switch", { name: "Local workspace analytics" });
    const initialChecked = (await consentSwitch.getAttribute("aria-checked")) === "true";
    await consentSwitch.click();
    await expect(page.getByText(/Updated consent for "Local workspace analytics"/i)).toBeVisible();

    await page.reload();
    await page.getByRole("tab", { name: /Privacy & Export/i }).click();
    await expect(page.getByRole("switch", { name: "Local workspace analytics" })).toHaveAttribute(
      "aria-checked",
      String(!initialChecked),
    );

    // Delete button stays disabled unless phrase === DELETE and email entered
    await expect(page.getByRole("button", { name: /Permanently delete account/i })).toBeDisabled();

    const settingsOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(settingsOverflow).toBe(false);
  });
});
