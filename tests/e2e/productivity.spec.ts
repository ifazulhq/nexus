import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";

const prisma = new PrismaClient();

test.describe("Phase A3 Goals, Milestones, Tasks & Habits", () => {
  const uniqueId = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const email = `e2e-p3-${uniqueId}@test.local`;
  const password = "StrongNexusPassword!2026";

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

  test("creates goal with milestone, task with subtask, and habit with check-in persistence", async ({
    page,
  }) => {
    // Register directly
    await page.goto("/register");
    await page.getByLabel("Full name").fill("Phase A3 Tester");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/onboarding/, { timeout: 15_000 });

    // Goals & Milestones
    await page.goto("/goals");
    await expect(page.getByRole("heading", { name: /Goals & milestones/i })).toBeVisible();
    await page.getByRole("button", { name: "New goal" }).click();
    await page.getByLabel("Title").fill("Read 12 books");
    await page.getByRole("button", { name: "Create goal" }).click();
    await expect(page.getByText("Read 12 books")).toBeVisible();

    await page.getByLabel("Add milestone to Read 12 books").fill("Finish book 1");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("Finish book 1")).toBeVisible();
    await page.getByRole("button", { name: "Complete milestone Finish book 1" }).click();
    await expect(page.getByText("100%")).toBeVisible();

    // Tasks & Subtasks
    await page.goto("/tasks");
    await expect(page.getByRole("heading", { name: /Goals & tasks/i })).toBeVisible();
    await page.getByLabel("Quick add task").fill("Draft quarterly plan");
    await page.getByRole("button", { name: "Add task" }).click();
    await expect(page.getByText("Draft quarterly plan")).toBeVisible();

    await page.getByLabel("Add subtask to Draft quarterly plan").fill("Outline objectives");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("Outline objectives")).toBeVisible();

    // Switch to Board layout
    await page.getByRole("button", { name: "Board view" }).click();
    await expect(page.getByRole("heading", { name: "To do" })).toBeVisible();

    // Habits & Heatmap
    await page.goto("/habits");
    await expect(page.getByRole("heading", { name: /^Habits$/i })).toBeVisible();
    await page.getByRole("button", { name: "New habit" }).click();
    await page.getByLabel("Title").fill("Daily walk");
    await page.getByRole("button", { name: "Create habit" }).click();
    await expect(page.getByText("Daily walk")).toBeVisible();

    await page.getByRole("button", { name: "Mark done" }).click();
    await expect(page.getByRole("button", { name: "Completed today" })).toBeVisible();

    await page.reload();
    await expect(page.getByRole("button", { name: "Completed today" })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
