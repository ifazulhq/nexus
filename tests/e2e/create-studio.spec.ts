import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase C4 Create Studio & Proactive Insights", () => {
  test("creates a draft, edits version, previews safely, creates export job, and generates insights", async ({
    page,
  }, testInfo) => {
    const tag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";
    const runId = `${tag}-${String(Date.now()).slice(-6)}`;
    const title = `Release Note ${runId}`;

    await page.goto("/create");
    await expect(page.getByRole("heading", { name: /^Create Studio$/i })).toBeVisible();

    await page.getByLabel("Title", { exact: true }).fill(title);
    await page.getByLabel("Brief / context notes").fill("Summary for Phase C4 verification.");
    await page.getByRole("button", { name: "Create draft" }).click();
    await expect(page.getByText(new RegExp(`Draft "${title}" created \\(v1\\)`))).toBeVisible();

    await page.getByLabel(/Content \(Markdown/i).fill(`# ${title}\n- Verified bullet item`);
    await page.getByRole("button", { name: "Save new version" }).click();
    await expect(page.getByText(/Saved version v2/i)).toBeVisible();

    await page.getByRole("button", { name: "Preview" }).click();
    await expect(page.getByText("• Verified bullet item")).toBeVisible();

    await page.getByRole("button", { name: /Markdown \(\.md\)/i }).click();
    await expect(page.getByText(/READY in the Exports tab/i)).toBeVisible();

    await page.getByRole("tab", { name: /Exports/i }).click();
    await expect(page.getByText("READY").first()).toBeVisible();

    await page.getByRole("tab", { name: /Proactive Insights/i }).click();
    await page.getByRole("button", { name: "Generate insights" }).click();
    await expect(page.getByText(/Proactive insights refreshed/i)).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
