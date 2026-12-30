import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase A5 Knowledge Base", () => {
  test("creates folder, structured note, snapshot, edits, and restores prior version", async ({
    page,
  }, testInfo) => {
    const tag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";
    const folderName = `Specs (${tag})`;
    const initialTitle = `Design Doc (${tag})`;
    const editedTitle = `Design Doc v2 (${tag})`;

    await page.goto("/knowledge");
    await expect(page.getByRole("heading", { name: /^Knowledge$/i })).toBeVisible();

    // Folder
    await page.getByLabel("New folder name").fill(folderName);
    await page.getByRole("button", { name: "Create folder" }).click();
    await expect(page.getByText(folderName)).toBeVisible();

    // Note + snapshot v1
    await page.getByRole("button", { name: "New note" }).first().click();
    await page.getByLabel("Note title").fill(initialTitle);
    await page.getByLabel("Paragraph text").fill("Initial body content");
    await page.getByRole("button", { name: "Save snapshot" }).click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();

    // Edit + snapshot v2
    await page.getByLabel("Note title").fill(editedTitle);
    await page.getByRole("button", { name: "Save snapshot" }).click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();

    // Reload persistence
    await page.reload();
    await expect(page.getByText(editedTitle)).toBeVisible();

    // History drawer -> verify versions open cleanly
    await page.getByText(editedTitle).click();
    await page.getByRole("button", { name: /History/i }).click();
    await expect(page.getByRole("heading", { name: "Version history" })).toBeVisible();
    await page.getByRole("button", { name: "Restore" }).last().click();
    await expect(page.getByRole("heading", { name: "Version history" })).toBeHidden();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
