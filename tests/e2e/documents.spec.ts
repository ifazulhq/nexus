import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase B2 Documents & Receipt Capture", () => {
  test("uploads document with extraction, reviews receipt into Finance transaction, and deletes cleanly", async ({
    page,
  }, testInfo) => {
    const tag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";
    const runId = `${tag}-${Date.now()}`;
    const fileName = `receipt-note-${runId}.txt`;
    const merchant = `Stationery Store (${runId})`;

    await page.goto("/documents");
    await expect(page.getByRole("heading", { name: /Documents & Receipts/i })).toBeVisible();
    await expect(page.getByText(/Antivirus scanning:/i)).toBeVisible();

    // Upload a text receipt with Flag as receipt enabled
    await page.locator("#doc-file-input").setInputFiles({
      name: fileName,
      mimeType: "text/plain",
      buffer: Buffer.from(`Receipt from ${merchant}\nTotal USD 18.75`),
    });
    await page.getByRole("switch", { name: /Flag as receipt/i }).click();
    await page.getByRole("button", { name: "Upload securely" }).click();
    await expect(page.getByText(fileName, { exact: true })).toBeVisible();
    await expect(page.getByText("EXTRACTED", { exact: true }).first()).toBeVisible();

    // Inspect extracted text in drawer for THIS uploaded document
    const actionBar = page.getByRole("button", { name: `Delete ${fileName}` }).locator("xpath=..");
    await actionBar.getByRole("button", { name: "Inspect" }).click();
    await expect(
      page.getByText(new RegExp(`Receipt from ${merchant.replace(/[()]/g, "\\$&")}`)),
    ).toBeVisible();
    await page.keyboard.press("Escape");

    // Review receipt proposal -> confirm to Finance transaction
    await page.getByRole("tab", { name: /Receipts/i }).click();
    await expect(
      page.getByText(/OCR provider not configured|enter fields manually/i).first(),
    ).toBeVisible();
    const receiptCard = page
      .getByRole("heading", { name: fileName, exact: true })
      .locator("xpath=../../..");
    await receiptCard.getByLabel("Amount *").fill("18.75");
    await receiptCard.getByLabel("Merchant").fill(merchant);
    await receiptCard.getByRole("button", { name: /Confirm & create transaction/i }).click();
    await expect(page.getByText(/Receipt confirmed and recorded/i)).toBeVisible();

    // Delete uploaded document & verify cascade cleanup
    await page.getByRole("tab", { name: /Documents/i }).click();
    await page.getByRole("button", { name: `Delete ${fileName}` }).click();
    await page.getByRole("button", { name: "Delete document" }).click();
    await expect(page.getByText(/along with stored bytes and chunks/i)).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
