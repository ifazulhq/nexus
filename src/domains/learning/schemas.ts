import { z } from "zod";

const isoDate = z
  .string()
  .datetime({ offset: true })
  .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/));

const safeHttpUrl = z
  .string()
  .trim()
  .max(500)
  .refine((val) => {
    if (!val) return true;
    try {
      const parsed = new URL(val);
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
      return false;
    }
  }, "Resource URL must start with http:// or https://.");

export const learningPlanStatusSchema = z.enum(["ACTIVE", "PAUSED", "COMPLETED"]);

export const createLearningPlanSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    title: z.string().trim().min(1).max(160),
    goalSummary: z.string().trim().max(500).nullable().optional(),
    targetDate: isoDate.nullable().optional(),
    sourceCitation: z.string().trim().max(240).nullable().optional(),
  })
  .strict();

export const createLearningCourseSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    planId: z.string().trim().min(1).nullable().optional(),
    title: z.string().trim().min(1).max(160),
    provider: z.string().trim().max(120).nullable().optional(),
    resourceUrl: safeHttpUrl.nullable().optional(),
    noteId: z.string().trim().min(1).nullable().optional(),
    documentId: z.string().trim().min(1).nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export const toggleCourseSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    completed: z.boolean(),
  })
  .strict();

export const createStudySessionSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    planId: z.string().trim().min(1).nullable().optional(),
    courseId: z.string().trim().min(1).nullable().optional(),
    topic: z.string().trim().min(1).max(160),
    durationMinutes: z.number().int().min(1).max(1440),
    sourceNote: z.string().trim().max(300).nullable().optional(),
    studiedAt: isoDate.optional(),
  })
  .strict();

export const createFlashcardSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    courseId: z.string().trim().min(1).nullable().optional(),
    deck: z.string().trim().min(1).max(80).default("General"),
    front: z.string().trim().min(1).max(400),
    back: z.string().trim().min(1).max(800),
    sourceCitation: z.string().trim().max(240).nullable().optional(),
  })
  .strict();

export const reviewFlashcardSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    quality: z.number().int().min(0).max(5),
  })
  .strict();

export const quizQuestionSchema = z
  .object({
    prompt: z.string().trim().min(1).max(300),
    options: z.array(z.string().trim().min(1).max(160)).min(2).max(6),
    correctIndex: z.number().int().min(0).max(5),
    sourceCitation: z.string().trim().max(240).nullable().optional(),
  })
  .superRefine((q, ctx) => {
    if (q.correctIndex >= q.options.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "correctIndex must point to an existing option.",
        path: ["correctIndex"],
      });
    }
  });

export const createQuizSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    courseId: z.string().trim().min(1).nullable().optional(),
    title: z.string().trim().min(1).max(160),
    sourceCitation: z.string().trim().max(240).nullable().optional(),
    questions: z.array(quizQuestionSchema).min(1).max(20),
  })
  .strict();

export const submitQuizAttemptSchema = z
  .object({
    workspaceId: z.string().trim().min(1).optional(),
    answers: z.array(z.number().int().min(0).max(5)).min(1).max(20),
  })
  .strict();

export type QuizQuestionInput = z.infer<typeof quizQuestionSchema>;
