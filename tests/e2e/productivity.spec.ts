import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase A3 Goals, Milestones, Tasks & Habits", () => {
  test("creates goal with milestone, task with subtask, and habit with check-in persistence", async ({
    page,
  }, testInfo) => {
    const tag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";
    const goalTitle = `Read 12 books (${tag})`;
    const milestoneTitle = `Finish book 1 (${tag})`;
    const taskTitle = `Draft quarterly plan (${tag})`;
    const subtaskTitle = `Outline objectives (${tag})`;
    const habitTitle = `Daily walk (${tag})`;

    // Goals & Milestones
    await page.goto("/goals");
    await expect(page.getByRole("heading", { name: /Goals & milestones/i })).toBeVisible();
    await page.getByRole("button", { name: "New goal" }).click();
    await page.getByLabel("Title").fill(goalTitle);
    await page.getByRole("button", { name: "Create goal" }).click();
    await expect(page.getByText(goalTitle)).toBeVisible();

    await page.getByLabel(`Add milestone to ${goalTitle}`).fill(milestoneTitle);
    await page.getByLabel(`Add milestone to ${goalTitle}`).press("Enter");
    await expect(page.getByText(milestoneTitle)).toBeVisible();
    await page.getByRole("button", { name: `Complete milestone ${milestoneTitle}` }).click();
    await expect(page.getByRole("progressbar", { name: `${goalTitle} progress` })).toHaveAttribute(
      "aria-valuenow",
      "100",
    );

    // Tasks & Subtasks
    await page.goto("/tasks");
    await expect(page.getByRole("heading", { name: /Goals & tasks/i })).toBeVisible();
    await page.getByLabel("Quick add task").fill(taskTitle);
    await page.getByRole("button", { name: "Add task" }).click();
    await expect(page.getByText(taskTitle)).toBeVisible();

    await page.getByLabel(`Add subtask to ${taskTitle}`).fill(subtaskTitle);
    await page.getByLabel(`Add subtask to ${taskTitle}`).press("Enter");
    await expect(page.getByText(subtaskTitle)).toBeVisible();

    // Switch to Board layout
    await page.getByRole("button", { name: "Board view" }).click();
    await expect(page.getByRole("heading", { name: "To do" })).toBeVisible();

    // Habits & Heatmap
    await page.goto("/habits");
    await expect(page.getByRole("heading", { name: /^Habits$/i })).toBeVisible();
    await page.getByRole("button", { name: "New habit" }).click();
    await page.getByLabel("Title").fill(habitTitle);
    await page.getByRole("button", { name: "Create habit" }).click();
    const habitHeader = page
      .getByRole("heading", { name: habitTitle })
      .locator("xpath=ancestor::div[contains(@class,'justify-between')][1]");
    await expect(habitHeader).toBeVisible();
    await habitHeader.getByRole("button", { name: "Mark done" }).click();
    await expect(habitHeader.getByRole("button", { name: "Completed today" })).toBeVisible();

    await page.reload();
    const reloadedHeader = page
      .getByRole("heading", { name: habitTitle })
      .locator("xpath=ancestor::div[contains(@class,'justify-between')][1]");
    await expect(reloadedHeader.getByRole("button", { name: "Completed today" })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
