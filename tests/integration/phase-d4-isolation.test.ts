import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import {
  createFlashcard,
  createLearningCourse,
  createLearningPlan,
  createQuiz,
  createStudySession,
  getLearningSnapshot,
  reviewFlashcard,
  submitQuizAttempt,
  toggleLearningCourse,
} from "@/domains/learning/service";
import {
  createMealEntry,
  createSleepLog,
  createWaterLog,
  createWellnessAppointment,
  createWellnessGoal,
  createWorkoutLog,
  getWellnessSnapshot,
} from "@/domains/wellness/service";

describe("Phase D4 Learning & Wellness heightened privacy isolation, SM-2 & grading", () => {
  const suffix = randomUUID().slice(0, 8);
  let userAId = "";
  let userBId = "";
  let sharedWsId = "";

  beforeAll(async () => {
    const [uA, uB] = await Promise.all([
      db.user.create({ data: { email: `d4-a-${suffix}@test.local`, name: "D4 Alpha" } }),
      db.user.create({ data: { email: `d4-b-${suffix}@test.local`, name: "D4 Beta" } }),
    ]);
    userAId = uA.id;
    userBId = uB.id;
    await ensureUserBootstrapped({ userId: userAId, name: uA.name, email: uA.email });
    await ensureUserBootstrapped({ userId: userBId, name: uB.name, email: uB.email });

    // User A is OWNER, User B is ADMIN in a SHARED workspace — neither may see the other's private records!
    sharedWsId = (
      await db.workspace.create({
        data: {
          name: `Shared D4 ${suffix}`,
          slug: `shared-d4-${suffix}`,
          type: "SHARED",
          ownerUserId: userAId,
          members: {
            create: [
              { userId: userAId, role: "OWNER", status: "ACTIVE" },
              { userId: userBId, role: "ADMIN", status: "ACTIVE" },
            ],
          },
        },
      })
    ).id;
  });

  afterAll(async () => {
    const ids = [userAId, userBId].filter(Boolean);
    if (ids.length > 0) {
      await db.workspace.deleteMany({ where: { ownerUserId: { in: ids } } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
    }
    await db.$disconnect();
  });

  it("tracks learning plans, SM-2 flashcards, server-graded quizzes, and hides correctIndex", async () => {
    const plan = await createLearningPlan(sharedWsId, userAId, {
      title: `TypeScript ${suffix}`,
      goalSummary: "Master generics",
    });
    const course = await createLearningCourse(sharedWsId, userAId, {
      planId: plan.id,
      title: `Advanced Types ${suffix}`,
      provider: "Handbook",
    });
    await toggleLearningCourse(sharedWsId, userAId, course.id, true);
    await createStudySession(sharedWsId, userAId, {
      planId: plan.id,
      courseId: course.id,
      topic: "Conditional types",
      durationMinutes: 45,
      sourceNote: "Handbook §4",
    });

    const card = await createFlashcard(sharedWsId, userAId, {
      courseId: course.id,
      deck: "TS",
      front: "What does infer do?",
      back: "Introduces a type variable in conditional types.",
      sourceCitation: "TS Handbook",
    });
    const reviewed = await reviewFlashcard(sharedWsId, userAId, card.id, 4);
    expect(reviewed.repetitions).toBe(1);
    expect(reviewed.intervalDays).toBe(1);

    const quiz = await createQuiz(sharedWsId, userAId, {
      courseId: course.id,
      title: `Generics Quiz ${suffix}`,
      sourceCitation: "TS Handbook",
      questions: [
        {
          prompt: "Which keyword narrows unions?",
          options: ["typeof", "goto"],
          correctIndex: 0,
        },
      ],
    });
    expect("correctIndex" in (quiz.questions[0] ?? {})).toBe(false);

    const attempt = await submitQuizAttempt(sharedWsId, userAId, quiz.id, [0]);
    expect(attempt.score).toBe(1);
    expect(attempt.totalQuestions).toBe(1);

    const aSnap = await getLearningSnapshot(sharedWsId, userAId);
    expect(aSnap.stats.totalStudyMinutes).toBe(45);
    expect(aSnap.stats.completedCourses).toBe(1);
    expect(aSnap.quizzes[0]?.questions[0]).not.toHaveProperty("correctIndex");

    // Shared workspace ADMIN (User B) CANNOT see or mutate User A's learning records
    const bSnap = await getLearningSnapshot(sharedWsId, userBId);
    expect(bSnap.plans).toHaveLength(0);
    expect(bSnap.courses).toHaveLength(0);
    expect(bSnap.flashcards).toHaveLength(0);
    expect(bSnap.quizzes).toHaveLength(0);

    await expect(reviewFlashcard(sharedWsId, userBId, card.id, 5)).rejects.toThrow(/not found/i);
    await expect(submitQuizAttempt(sharedWsId, userBId, quiz.id, [0])).rejects.toThrow(
      /not found/i,
    );
  });

  it("isolates Wellness logs strictly per owner (even from OWNER) and tags user_entered", async () => {
    // User B logs private wellness entries inside the shared workspace where User A is OWNER
    const workout = await createWorkoutLog(sharedWsId, userBId, {
      activityType: "Cycling",
      durationMinutes: 40,
      intensity: "HIGH",
    });
    expect(workout.source).toBe("user_entered");

    await createSleepLog(sharedWsId, userBId, { hours: 7.5, quality: 4 });
    await createWaterLog(sharedWsId, userBId, { amountMl: 500 });
    await createMealEntry(sharedWsId, userBId, {
      mealType: "BREAKFAST",
      description: "Yogurt and oats",
    });
    await createWellnessGoal(sharedWsId, userBId, {
      metric: "WATER_ML_DAILY",
      title: "Hydration",
      targetValue: 2000,
      unit: "ml",
    });
    await createWellnessAppointment(sharedWsId, userBId, {
      title: "Annual checkup",
      providerLabel: "Clinic",
      scheduledAt: "2027-04-01T09:30",
      timezone: "America/New_York",
    });

    const bSnap = await getWellnessSnapshot(sharedWsId, userBId);
    expect(bSnap.trends.workoutMinutes7d).toBe(40);
    expect(bSnap.trends.avgSleepHours7d).toBe(7.5);
    expect(bSnap.trends.waterMlToday).toBe(500);
    expect(bSnap.trends.activeGoalsCount).toBe(1);
    expect(bSnap.disclaimers.nonDiagnostic).toMatch(/does not diagnose/i);
    expect(bSnap.disclaimers.healthIntegrations).toMatch(/not configured/i);
    expect(bSnap.appointments[0]?.timezone).toBe("America/New_York");

    // Workspace OWNER (User A) MUST see zero of User B's private wellness entries
    const aSnap = await getWellnessSnapshot(sharedWsId, userAId);
    expect(aSnap.workouts).toHaveLength(0);
    expect(aSnap.sleepLogs).toHaveLength(0);
    expect(aSnap.waterLogs).toHaveLength(0);
    expect(aSnap.meals).toHaveLength(0);
    expect(aSnap.goals).toHaveLength(0);
    expect(aSnap.appointments).toHaveLength(0);
  });
});
