import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase D3 Daily Life (Travel, Household & Life Admin Radar)", () => {
  test("creates trip with itinerary & packing, adds household items, and manages Life Admin radar", async ({
    page,
  }, testInfo) => {
    const tag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";
    const runId = `${tag}-${String(Date.now()).slice(-6)}`;
    const tripTitle = `Kyoto ${runId}`;
    const taskTitle = `Check detectors ${runId}`;
    const billTitle = `Water ${runId}`;
    const oblTitle = `Vehicle reg ${runId}`;

    await page.goto("/life");
    await expect(page.getByRole("heading", { name: /^Daily Life$/i })).toBeVisible();
    await expect(page.getByText(/Booking\/Maps API not configured/i)).toBeVisible();

    // Travel
    await page.getByLabel("Trip title").fill(tripTitle);
    await page.getByLabel("Destination").fill("Kyoto, Japan");
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page.getByRole("heading", { name: tripTitle, exact: true })).toBeVisible();

    const tripCard = page.getByRole("article", { name: tripTitle });
    await tripCard.getByLabel(`Itinerary stop for ${tripTitle}`).fill("Fushimi Inari");
    await tripCard.getByRole("button", { name: "Add stop" }).click();
    await expect(tripCard.getByText("Fushimi Inari")).toBeVisible();

    await tripCard.getByLabel(`Packing item for ${tripTitle}`).fill("Travel adapter");
    await tripCard.getByRole("button", { name: "Pack", exact: true }).click();
    await expect(tripCard.getByText("Travel adapter")).toBeVisible();

    // Home & Household
    await page.getByRole("tab", { name: /Home & Household/i }).click();
    await page.getByLabel("New household task").fill(taskTitle);
    await page.getByRole("button", { name: "Add task" }).click();
    await expect(page.getByText(taskTitle)).toBeVisible();

    await page.getByLabel("Bill title").fill(billTitle);
    await page.getByLabel("Bill amount").fill("42.50");
    await page.getByRole("button", { name: "Add bill" }).click();
    await expect(page.getByText(billTitle)).toBeVisible();

    // Life Admin Radar
    await page.getByRole("tab", { name: /Life Admin Radar/i }).click();
    await expect(
      page.getByText(/never claims official government or provider renewals/i),
    ).toBeVisible();
    await page.getByLabel("Title", { exact: true }).fill(oblTitle);
    await page.getByRole("button", { name: "Add to radar" }).click();
    await expect(page.getByText(oblTitle).first()).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
