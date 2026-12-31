import { expect, test } from "@playwright/test";

test.use({ storageState: "test-results/.auth/user.json" });

test.describe("Phase D4 Learning & Wellness", () => {
  test("creates learning plan, SM-2 flashcard review, server-graded quiz, and private wellness logs", async ({
    page,
  }, testInfo) => {
    const tag = testInfo.project.name === "mobile-chromium" ? "mobile" : "desktop";
    const runId = `${tag}-${String(Date.now()).slice(-6)}`;
    const planTitle = `Systems ${runId}`;
    const cardFront = `What is ACID ${runId}?`;
    const quizTitle = `SQL Check ${runId}`;
    const workoutName = `Jog ${runId}`;

    // 1. Learning
    await page.goto("/learning");
    await expect(page.getByRole("heading", { name: /^Learning$/i })).toBeVisible();
    await expect(page.getByText(/Offline SM-2 active/i)).toBeVisible();

    await page.getByLabel("Plan title").fill(planTitle);
    await page.getByRole("button", { name: "Add plan" }).click();
    await expect(page.getByText(planTitle).first()).toBeVisible();

    await page.getByRole("tab", { name: /Flashcards \(SM-2\)/i }).click();
    await page.getByLabel("Front (prompt)").fill(cardFront);
    await page.getByLabel("Back (answer)").fill("Atomicity, Consistency, Isolation, Durability");
    await page.getByRole("button", { name: "Add card" }).click();

    const card = page.getByRole("article", { name: cardFront });
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "Show answer" }).click();
    await card.getByRole("button", { name: "Good" }).click();
    await expect(card.getByText(/Next in 1d/i)).toBeVisible();

    await page.getByRole("tab", { name: /Quizzes/i }).click();
    await page.getByLabel("Quiz title").fill(quizTitle);
    await page.getByLabel("Question prompt").fill("Default index in PostgreSQL?");
    await page.getByLabel("Options (one per line)").fill("B-Tree\nHash");
    await page.getByLabel("Correct option index (0-based)").fill("0");
    await page.getByRole("button", { name: "Create quiz" }).click();

    const quizCard = page.getByRole("article", { name: quizTitle });
    await expect(quizCard).toBeVisible();
    await quizCard.getByRole("button", { name: "Submit attempt" }).click();
    await expect(quizCard.getByText(/Scored 1\/1/i)).toBeVisible();

    const learningOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(learningOverflow).toBe(false);

    // 2. Wellness
    await page.goto("/wellness");
    await expect(page.getByRole("heading", { name: /^Wellness$/i })).toBeVisible();
    await expect(page.getByText(/Health sync not configured/i)).toBeVisible();
    await expect(page.getByText(/does not diagnose conditions/i)).toBeVisible();

    await page.getByLabel("Activity", { exact: true }).fill(workoutName);
    await page.getByRole("button", { name: "Log workout" }).click();
    await expect(page.getByText(workoutName)).toBeVisible();

    await page.getByRole("button", { name: "+250 ml" }).click();
    await expect(page.getByText(/Logged 250 ml water/i)).toBeVisible();

    await page.getByRole("tab", { name: /Sleep & Meals/i }).click();
    await page.getByRole("button", { name: "Log sleep" }).click();
    await expect(page.getByText(/Sleep log saved/i)).toBeVisible();

    await page.getByLabel("Meal description").fill(`Salad ${runId}`);
    await page.getByRole("button", { name: "Save meal" }).click();
    await expect(page.getByText(`Salad ${runId}`)).toBeVisible();

    const wellnessOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(wellnessOverflow).toBe(false);
  });
});
