import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";

const prisma = new PrismaClient();

test.describe("Phase A2 auth, 9-step onboarding, workspaces, and settings", () => {
  const uniqueId = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const email = `e2e-nexus-${uniqueId}@test.local`;
  const password = "StrongNexusPassword!2026";
  const displayName = "NEXUS E2E User";

  test.afterAll(async () => {
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (user) {
      await prisma.auditLog.deleteMany({ where: { actorUserId: user.id } });
      await prisma.activityEvent.deleteMany({ where: { actorUserId: user.id } });
      await prisma.workspace.deleteMany({ where: { ownerUserId: user.id } });
      await prisma.user.delete({ where: { id: user.id } });
    }
    await prisma.$disconnect();
  });

  test("redirects unauthenticated /overview to /sign-in", async ({ page }) => {
    await page.goto("/overview");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Foverview/);
    await expect(page.getByRole("heading", { name: /Sign in to NEXUS/i })).toBeVisible();
  });

  test("completes register → 9-step onboarding → workspaces → settings → sign out → sign in", async ({
    page,
  }) => {
    // 1. Register
    await page.goto("/register");
    await page.getByLabel("Full name").fill(displayName);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page).toHaveURL(/\/onboarding/, { timeout: 15_000 });
    await expect(page.getByRole("heading", { name: /Welcome to NEXUS/i })).toBeVisible();

    // Step 1 (Welcome) -> Step 6 (Integrations)
    await page.getByRole("button", { name: "Continue" }).click(); // -> Step 2 Account
    await expect(page.getByText(email)).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click(); // -> Step 3 Preferences
    await page.getByRole("button", { name: "Continue" }).click(); // -> Step 4 Modules
    await page.getByRole("button", { name: "Continue" }).click(); // -> Step 5 Widgets
    await page.getByRole("button", { name: "Continue" }).click(); // -> Step 6 Integrations
    await page.getByRole("button", { name: "Skip for now" }).click(); // -> Step 7 AI & Privacy

    // Step 7 requires explicit AI memory acknowledgement
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(
      page.getByText(/Please acknowledge how NEXUS handles AI memory and permissions/i),
    ).toBeVisible();
    await page.getByRole("switch", { name: /Acknowledge AI memory and permissions/i }).click();
    await page.getByRole("button", { name: "Continue" }).click(); // -> Step 8 Assistant
    await page.getByRole("button", { name: "Continue" }).click(); // -> Step 9 Finish
    await page.getByRole("button", { name: "Complete setup" }).click();

    await expect(page).toHaveURL(/\/overview/, { timeout: 15_000 });
    await expect(page.getByRole("heading", { name: new RegExp(displayName) })).toBeVisible();

    // Verify no horizontal overflow on overview
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    // Navigate to Workspaces and create + rename a shared workspace
    await page.goto("/workspaces");
    await expect(page).toHaveURL(/\/workspaces/);
    await page.getByRole("button", { name: "New shared workspace" }).click();
    await page.getByLabel("Workspace name").fill("QA Household");
    await page.getByRole("button", { name: "Create workspace" }).click();
    await expect(page.getByRole("heading", { name: "QA Household", exact: true })).toBeVisible();

    await page.reload();
    await expect(page.getByRole("heading", { name: "QA Household", exact: true })).toBeVisible();

    // Navigate to Settings and verify profile update & active session list
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: /Settings & privacy/i })).toBeVisible();
    await page.getByLabel("Display name").fill(`${displayName} Updated`);
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Profile preferences saved.")).toBeVisible();

    await page.getByRole("tab", { name: /Security & Sessions/i }).click();
    await expect(page.getByText("Current", { exact: true })).toBeVisible();

    // Sign out via account menu
    await page
      .getByRole("button", { name: new RegExp(displayName) })
      .first()
      .click();
    await page.getByRole("menuitem", { name: /Sign out/i }).click();
    await expect(page).toHaveURL(/\/sign-in/, { timeout: 15_000 });

    // Confirm protected route redirects again
    await page.goto("/overview");
    await expect(page).toHaveURL(/\/sign-in/);

    // Sign back in
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/overview/, { timeout: 15_000 });
    await expect(
      page.getByRole("heading", { name: new RegExp(`${displayName} Updated`) }),
    ).toBeVisible();
  });
});
