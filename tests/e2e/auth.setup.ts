import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test as setup } from "@playwright/test";

const authDir = resolve(process.cwd(), "test-results/.auth");
const authFile = resolve(authDir, "user.json");
const metaFile = resolve(authDir, "user.meta.json");

setup("authenticate shared E2E user via real /register flow", async ({ page }) => {
  mkdirSync(authDir, { recursive: true });
  const uniqueId = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const email = `e2e-shared-${uniqueId}@test.local`;
  const password = "StrongNexusPassword!2026";

  await page.goto("/register");
  await page.getByLabel("Full name").fill("NEXUS Shared E2E");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/onboarding/, { timeout: 15_000 });
  await page.context().storageState({ path: authFile });
  writeFileSync(metaFile, JSON.stringify({ email }), "utf8");
});
