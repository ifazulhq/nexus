import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { computeNextSm2 } from "./sm2";
import type { QuizQuestionInput } from "./schemas";
import type { Prisma } from "@prisma/client";

function parseDate(raw: string): Date {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T00:00:00.000Z`) : new Date(raw);
  if (Number.isNaN(d.getTime())) throw new AppError("VALIDATION_ERROR", "Invalid date.", 400);
  return d;
}

function asQuestions(raw: Prisma.JsonValue): QuizQuestionInput[] {
  return Array.isArray(raw) ? (raw as unknown as QuizQuestionInput[]) : [];
}

export async function getLearningSnapshot(workspaceId: string, ownerUserId: string) {
  const now = new Date();
  const [plans, courses, sessions, flashcards, quizzes] = await Promise.all([
    db.learningPlan.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    db.learningCourse.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: [{ completed: "asc" }, { createdAt: "desc" }],
      take: 50,
    }),
    db.studySession.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: { studiedAt: "desc" },
      take: 50,
    }),
    db.flashcard.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: { dueAt: "asc" },
      take: 100,
    }),
    db.quiz.findMany({
      where: { workspaceId, ownerUserId },
      include: {
        attempts: { orderBy: { submittedAt: "desc" }, take: 5 },
      },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);

  const totalStudyMinutes = sessions.reduce((acc, s) => acc + s.durationMinutes, 0);
  const completedCourses = courses.filter((c) => c.completed).length;
  const dueFlashcardsCount = flashcards.filter((f) => f.dueAt.getTime() <= now.getTime()).length;

  return {
    plans: plans.map((p) => ({
      id: p.id,
      title: p.title,
      goalSummary: p.goalSummary,
      targetDate: p.targetDate ? p.targetDate.toISOString() : null,
      status: p.status,
      sourceCitation: p.sourceCitation,
      createdAt: p.createdAt.toISOString(),
    })),
    courses: courses.map((c) => ({
      id: c.id,
      planId: c.planId,
      title: c.title,
      provider: c.provider,
      resourceUrl: c.resourceUrl,
      noteId: c.noteId,
      documentId: c.documentId,
      completed: c.completed,
      completedAt: c.completedAt ? c.completedAt.toISOString() : null,
      notes: c.notes,
    })),
    sessions: sessions.map((s) => ({
      id: s.id,
      planId: s.planId,
      courseId: s.courseId,
      topic: s.topic,
      durationMinutes: s.durationMinutes,
      sourceNote: s.sourceNote,
      studiedAt: s.studiedAt.toISOString(),
    })),
    flashcards: flashcards.map((f) => ({
      id: f.id,
      courseId: f.courseId,
      deck: f.deck,
      front: f.front,
      back: f.back,
      sourceCitation: f.sourceCitation,
      easeFactor: f.easeFactor,
      intervalDays: f.intervalDays,
      repetitions: f.repetitions,
      dueAt: f.dueAt.toISOString(),
      isDue: f.dueAt.getTime() <= now.getTime(),
      lastReviewedAt: f.lastReviewedAt ? f.lastReviewedAt.toISOString() : null,
    })),
    quizzes: quizzes.map((q) => {
      const questions = asQuestions(q.questionsJson);
      return {
        id: q.id,
        courseId: q.courseId,
        title: q.title,
        sourceCitation: q.sourceCitation,
        aiGenerated: q.aiGenerated,
        questions: questions.map((item) => ({
          prompt: item.prompt,
          options: item.options,
          sourceCitation: item.sourceCitation ?? null,
        })),
        attempts: q.attempts.map((a) => ({
          id: a.id,
          score: a.score,
          totalQuestions: a.totalQuestions,
          submittedAt: a.submittedAt.toISOString(),
        })),
      };
    }),
    stats: {
      totalStudyMinutes,
      completedCourses,
      totalCourses: courses.length,
      dueFlashcardsCount,
      totalFlashcards: flashcards.length,
      totalQuizzes: quizzes.length,
    },
    aiNote:
      "Manual plans, SM-2 flashcards, and quizzes work offline without AI. Source citations remain attached to user-provided study items.",
  };
}

export async function createLearningPlan(
  workspaceId: string,
  ownerUserId: string,
  input: {
    title: string;
    goalSummary?: string | null;
    targetDate?: string | null;
    sourceCitation?: string | null;
  },
) {
  const row = await db.learningPlan.create({
    data: {
      workspaceId,
      ownerUserId,
      title: input.title,
      goalSummary: input.goalSummary ?? null,
      targetDate: input.targetDate ? parseDate(input.targetDate) : null,
      sourceCitation: input.sourceCitation ?? null,
    },
  });
  return {
    id: row.id,
    title: row.title,
    goalSummary: row.goalSummary,
    targetDate: row.targetDate ? row.targetDate.toISOString() : null,
    status: row.status,
    sourceCitation: row.sourceCitation,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function createLearningCourse(
  workspaceId: string,
  ownerUserId: string,
  input: {
    planId?: string | null;
    title: string;
    provider?: string | null;
    resourceUrl?: string | null;
    noteId?: string | null;
    documentId?: string | null;
    notes?: string | null;
  },
) {
  if (input.planId) {
    const plan = await db.learningPlan.findFirst({
      where: { id: input.planId, workspaceId, ownerUserId },
      select: { id: true },
    });
    if (!plan) throw new AppError("NOT_FOUND", "Learning plan not found.", 404);
  }
  if (input.noteId) {
    const note = await db.note.findFirst({
      where: { id: input.noteId, workspaceId, ownerUserId },
      select: { id: true },
    });
    if (!note) throw new AppError("NOT_FOUND", "Referenced note not found.", 404);
  }
  if (input.documentId) {
    const doc = await db.document.findFirst({
      where: { id: input.documentId, workspaceId, ownerUserId },
      select: { id: true },
    });
    if (!doc) throw new AppError("NOT_FOUND", "Referenced document not found.", 404);
  }

  const row = await db.learningCourse.create({
    data: {
      workspaceId,
      ownerUserId,
      planId: input.planId ?? null,
      title: input.title,
      provider: input.provider ?? null,
      resourceUrl: input.resourceUrl ? input.resourceUrl : null,
      noteId: input.noteId ?? null,
      documentId: input.documentId ?? null,
      notes: input.notes ?? null,
    },
  });
  return {
    id: row.id,
    planId: row.planId,
    title: row.title,
    provider: row.provider,
    resourceUrl: row.resourceUrl,
    noteId: row.noteId,
    documentId: row.documentId,
    completed: row.completed,
    completedAt: null,
    notes: row.notes,
  };
}

export async function toggleLearningCourse(
  workspaceId: string,
  ownerUserId: string,
  id: string,
  completed: boolean,
) {
  const existing = await db.learningCourse.findFirst({
    where: { id, workspaceId, ownerUserId },
    select: { id: true },
  });
  if (!existing) throw new AppError("NOT_FOUND", "Course not found.", 404);
  const updated = await db.learningCourse.update({
    where: { id },
    data: { completed, completedAt: completed ? new Date() : null },
  });
  return {
    id: updated.id,
    planId: updated.planId,
    title: updated.title,
    provider: updated.provider,
    resourceUrl: updated.resourceUrl,
    noteId: updated.noteId,
    documentId: updated.documentId,
    completed: updated.completed,
    completedAt: updated.completedAt ? updated.completedAt.toISOString() : null,
    notes: updated.notes,
  };
}

export async function createStudySession(
  workspaceId: string,
  ownerUserId: string,
  input: {
    planId?: string | null;
    courseId?: string | null;
    topic: string;
    durationMinutes: number;
    sourceNote?: string | null;
    studiedAt?: string;
  },
) {
  if (input.planId) {
    const plan = await db.learningPlan.findFirst({
      where: { id: input.planId, workspaceId, ownerUserId },
      select: { id: true },
    });
    if (!plan) throw new AppError("NOT_FOUND", "Learning plan not found.", 404);
  }
  if (input.courseId) {
    const course = await db.learningCourse.findFirst({
      where: { id: input.courseId, workspaceId, ownerUserId },
      select: { id: true },
    });
    if (!course) throw new AppError("NOT_FOUND", "Course not found.", 404);
  }

  const row = await db.studySession.create({
    data: {
      workspaceId,
      ownerUserId,
      planId: input.planId ?? null,
      courseId: input.courseId ?? null,
      topic: input.topic,
      durationMinutes: input.durationMinutes,
      sourceNote: input.sourceNote ?? null,
      studiedAt: input.studiedAt ? parseDate(input.studiedAt) : new Date(),
    },
  });
  return {
    id: row.id,
    planId: row.planId,
    courseId: row.courseId,
    topic: row.topic,
    durationMinutes: row.durationMinutes,
    sourceNote: row.sourceNote,
    studiedAt: row.studiedAt.toISOString(),
  };
}

export async function createFlashcard(
  workspaceId: string,
  ownerUserId: string,
  input: {
    courseId?: string | null;
    deck: string;
    front: string;
    back: string;
    sourceCitation?: string | null;
  },
) {
  if (input.courseId) {
    const course = await db.learningCourse.findFirst({
      where: { id: input.courseId, workspaceId, ownerUserId },
      select: { id: true },
    });
    if (!course) throw new AppError("NOT_FOUND", "Course not found.", 404);
  }

  const now = new Date();
  const row = await db.flashcard.create({
    data: {
      workspaceId,
      ownerUserId,
      courseId: input.courseId ?? null,
      deck: input.deck,
      front: input.front,
      back: input.back,
      sourceCitation: input.sourceCitation ?? null,
      dueAt: now,
    },
  });
  return {
    id: row.id,
    courseId: row.courseId,
    deck: row.deck,
    front: row.front,
    back: row.back,
    sourceCitation: row.sourceCitation,
    easeFactor: row.easeFactor,
    intervalDays: row.intervalDays,
    repetitions: row.repetitions,
    dueAt: row.dueAt.toISOString(),
    isDue: true,
    lastReviewedAt: null,
  };
}

export async function reviewFlashcard(
  workspaceId: string,
  ownerUserId: string,
  flashcardId: string,
  quality: number,
  now: Date = new Date(),
) {
  const existing = await db.flashcard.findFirst({
    where: { id: flashcardId, workspaceId, ownerUserId },
  });
  if (!existing) throw new AppError("NOT_FOUND", "Flashcard not found.", 404);

  const next = computeNextSm2(
    {
      easeFactor: existing.easeFactor,
      intervalDays: existing.intervalDays,
      repetitions: existing.repetitions,
    },
    quality,
    now,
  );

  const updated = await db.flashcard.update({
    where: { id: flashcardId },
    data: {
      easeFactor: next.easeFactor,
      intervalDays: next.intervalDays,
      repetitions: next.repetitions,
      dueAt: next.dueAt,
      lastReviewedAt: now,
    },
  });

  return {
    id: updated.id,
    courseId: updated.courseId,
    deck: updated.deck,
    front: updated.front,
    back: updated.back,
    sourceCitation: updated.sourceCitation,
    easeFactor: updated.easeFactor,
    intervalDays: updated.intervalDays,
    repetitions: updated.repetitions,
    dueAt: updated.dueAt.toISOString(),
    isDue: updated.dueAt.getTime() <= now.getTime(),
    lastReviewedAt: updated.lastReviewedAt ? updated.lastReviewedAt.toISOString() : null,
  };
}

export async function createQuiz(
  workspaceId: string,
  ownerUserId: string,
  input: {
    courseId?: string | null;
    title: string;
    sourceCitation?: string | null;
    questions: QuizQuestionInput[];
  },
) {
  if (input.courseId) {
    const course = await db.learningCourse.findFirst({
      where: { id: input.courseId, workspaceId, ownerUserId },
      select: { id: true },
    });
    if (!course) throw new AppError("NOT_FOUND", "Course not found.", 404);
  }

  const row = await db.quiz.create({
    data: {
      workspaceId,
      ownerUserId,
      courseId: input.courseId ?? null,
      title: input.title,
      sourceCitation: input.sourceCitation ?? null,
      questionsJson: input.questions as unknown as Prisma.InputJsonValue,
      aiGenerated: false,
    },
  });

  return {
    id: row.id,
    courseId: row.courseId,
    title: row.title,
    sourceCitation: row.sourceCitation,
    aiGenerated: row.aiGenerated,
    questions: input.questions.map((item) => ({
      prompt: item.prompt,
      options: item.options,
      sourceCitation: item.sourceCitation ?? null,
    })),
    attempts: [],
  };
}

export async function submitQuizAttempt(
  workspaceId: string,
  ownerUserId: string,
  quizId: string,
  answers: number[],
) {
  const quiz = await db.quiz.findFirst({
    where: { id: quizId, workspaceId, ownerUserId },
  });
  if (!quiz) throw new AppError("NOT_FOUND", "Quiz not found.", 404);

  const questions = asQuestions(quiz.questionsJson);
  if (answers.length !== questions.length) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Expected ${questions.length} answer(s), received ${answers.length}.`,
      400,
    );
  }

  let score = 0;
  const review = questions.map((q, idx) => {
    const selectedIndex = answers[idx] ?? -1;
    const correct = selectedIndex === q.correctIndex;
    if (correct) score += 1;
    return {
      prompt: q.prompt,
      selectedIndex,
      correctIndex: q.correctIndex,
      correct,
      sourceCitation: q.sourceCitation ?? null,
    };
  });

  const attempt = await db.quizAttempt.create({
    data: {
      quizId,
      ownerUserId,
      answersJson: answers as unknown as Prisma.InputJsonValue,
      score,
      totalQuestions: questions.length,
    },
  });

  return {
    id: attempt.id,
    score: attempt.score,
    totalQuestions: attempt.totalQuestions,
    submittedAt: attempt.submittedAt.toISOString(),
    review,
  };
}
