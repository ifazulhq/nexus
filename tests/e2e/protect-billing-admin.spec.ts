import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase D6 Protect, Billing, Ops Admin & PWA", () => {
  test("analyzes suspicious URL honestly, reports Stripe unconfigured, keeps /admin fail-closed, and serves manifest", async ({
    page,
    request,
  }, testInfo) => {
    const tag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";
    const badUrl = `http://paypa1-check-${tag}.zip/login`;

    // 1. Protect
    await page.goto("/protect");
    await expect(page.getByRole("heading", { name: /^Protect$/i })).toBeVisible();
    await expect(page.getByText(/External threat feeds not configured/i)).toBeVisible();
    await page.getByLabel("Input").fill(badUrl);
    await page.getByRole("button", { name: "Analyze risk" }).click();

    const analysisCard = page.getByRole("article", { name: badUrl });
    await expect(analysisCard).toBeVisible();
    await expect(analysisCard.getByText("HIGH", { exact: true })).toBeVisible();
    await expect(analysisCard.getByText(/BRAND_IMPERSONATION/i)).toBeVisible();

    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      ),
    ).toBe(false);

    // 2. Billing
    await page.goto("/billing");
    await expect(page.getByRole("heading", { name: /^Billing$/i })).toBeVisible();
    await expect(page.getByText(/Stripe not configured/i)).toBeVisible();
    await page.getByRole("button", { name: /Upgrade to Pro/i }).click();
    await expect(page.getByText(/No charge or fake upgrade was performed/i)).toBeVisible();

    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      ),
    ).toBe(false);

    // 3. Ops Admin (fail-closed 403 when OPS_ADMIN_EMAILS empty)
    await page.goto("/admin");
    await expect(page.getByText(/Access restricted \(403\)/i)).toBeVisible();

    // 4. PWA manifest
    const manifestRes = await request.get("/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const manifestJson = (await manifestRes.json()) as { short_name?: string };
    expect(manifestJson.short_name).toBe("NEXUS");
  });
});
