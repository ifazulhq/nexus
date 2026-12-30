import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase A4 Schedule, Reminders & Notifications", () => {
  test("creates overlapping events (shows Conflict), dispatches reminder, and manages notifications", async ({
    page,
  }, testInfo) => {
    const tag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";
    const evA = `Design review (${tag})`;
    const evB = `Sync call (${tag})`;
    const remTitle = `Check inbox (${tag})`;

    await page.goto("/schedule");
    await expect(page.getByRole("heading", { name: /Schedule & reminders/i })).toBeVisible();

    const start = new Date();
    start.setUTCMinutes(0, 0, 0);
    const end = new Date(start.getTime() + 60 * 60_000);
    const startVal = start.toISOString().slice(0, 16);
    const endVal = end.toISOString().slice(0, 16);

    // Event A
    await page.getByRole("button", { name: "New event" }).click();
    await page.getByLabel("Title").fill(evA);
    await page.getByLabel("Start (UTC)").fill(startVal);
    await page.getByLabel("End (UTC)").fill(endVal);
    await page.getByRole("button", { name: "Create event" }).click();
    await expect(page.getByText(evA)).toBeVisible();

    // Overlapping Event B
    await page.getByRole("button", { name: "New event" }).click();
    await page.getByLabel("Title").fill(evB);
    await page.getByLabel("Start (UTC)").fill(startVal);
    await page.getByLabel("End (UTC)").fill(endVal);
    await page.getByRole("button", { name: "Create event" }).click();
    await expect(page.getByText(evB)).toBeVisible();
    await expect(page.getByText("Conflict").first()).toBeVisible();

    // Switch calendar views
    await page.getByRole("button", { name: "Month", exact: true }).click();
    await page.getByRole("button", { name: "Agenda", exact: true }).click();
    await expect(page.getByText(evA)).toBeVisible();

    // Reminders tab -> create due reminder -> dispatch
    await page.getByRole("tab", { name: /Reminders/i }).click();
    await page.getByRole("button", { name: "New reminder" }).click();
    await page.getByLabel("Title").fill(remTitle);
    const pastVal = new Date(Date.now() - 5 * 60_000).toISOString().slice(0, 16);
    await page.getByLabel("Due at (UTC)").fill(pastVal);
    await page.getByRole("button", { name: "Create reminder" }).click();
    await expect(page.getByText(remTitle)).toBeVisible();

    await page.getByRole("button", { name: "Check due reminders" }).click();
    await expect(page.getByText(/Checked due reminders:/i)).toBeVisible();

    // Notifications centre
    await page.goto("/notifications");
    await expect(page.getByRole("heading", { name: /^Notifications$/i })).toBeVisible();
    await expect(page.getByText(remTitle)).toBeVisible();
    await page.getByRole("tab", { name: /Preferences & Quiet hours/i }).click();
    await expect(page.getByText("SCHEDULE", { exact: true })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
