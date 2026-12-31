import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase C3 Integrations Hub", () => {
  test("displays honest unconfigured provider states and encryption readiness without fake connections", async ({
    page,
  }) => {
    await page.goto("/integrations");
    await expect(page.getByRole("heading", { name: /^Integrations$/i })).toBeVisible();
    await expect(page.getByText(/AES-256-GCM ready|ENCRYPTION_KEY missing/i)).toBeVisible();
    await expect(page.getByText("Google Calendar", { exact: true })).toBeVisible();
    await expect(page.getByText("Microsoft Outlook Calendar", { exact: true })).toBeVisible();
    await expect(page.getByText("GitHub", { exact: true })).toBeVisible();
    await expect(page.getByText("Not Configured").first()).toBeVisible();
    await expect(page.getByText("Connected", { exact: true })).toHaveCount(0);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
