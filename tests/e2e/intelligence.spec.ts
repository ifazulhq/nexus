import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase B4 AI Intelligence & Memory", () => {
  test("streams honest grounding fallback, blocks secret memory, saves/archives/deletes memory, and checks usage", async ({
    page,
  }, testInfo) => {
    const tag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";
    const runId = `${tag}-${String(Date.now()).slice(-6)}`;
    const memoryText = `Prefer concise briefings (${runId})`;

    await page.goto("/intelligence");
    await expect(page.getByRole("heading", { name: /^Intelligence$/i })).toBeVisible();

    // 1. Chat: ask ungrounded finance question -> honest insufficient evidence response
    await page
      .getByLabel("Message NEXUS Intelligence")
      .fill(`How much did I spend on nonexistentmerchant${runId}?`);
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText(/Insufficient evidence in your workspace/i).first()).toBeVisible();

    // 2. Memory tab: refuse credential, then save -> archive -> permanently delete
    await page.getByRole("tab", { name: /Memory/i }).click();
    await page.getByLabel("Memory statement").fill("my password is supersecretvalue123");
    await page.getByRole("button", { name: "Save memory" }).click();
    await expect(page.getByText(/Refused to store sensitive content/i)).toBeVisible();

    await page.getByLabel("Memory statement").fill(memoryText);
    await page.getByRole("button", { name: "Save memory" }).click();
    await expect(page.getByText(memoryText)).toBeVisible();

    const memCard = page.getByText(memoryText).locator("xpath=../..");
    await memCard.getByRole("button", { name: "Archive" }).click();
    await expect(page.getByText(/Memory archived and embedding removed/i)).toBeVisible();

    await memCard.getByRole("button", { name: /Delete memory/i }).click();
    await page.getByRole("button", { name: "Delete memory" }).click();
    await expect(page.getByText(/permanently deleted/i)).toBeVisible();

    // 3. Providers & Usage tab
    await page.getByRole("tab", { name: /Providers & Usage/i }).click();
    await expect(page.getByRole("heading", { name: "Google Gemini", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "OpenAI", exact: true })).toBeVisible();
    await expect(page.getByText(/Daily usage/i)).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
