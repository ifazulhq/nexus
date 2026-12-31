"use client";

import * as React from "react";
import { BookOpen, Clock, Eye, GraduationCap, HelpCircle, Layers, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/shared/status-badge";

interface PlanDto {
  id: string;
  title: string;
  goalSummary: string | null;
  targetDate: string | null;
  status: string;
  sourceCitation: string | null;
  createdAt: string;
}

interface CourseDto {
  id: string;
  planId: string | null;
  title: string;
  provider: string | null;
  resourceUrl: string | null;
  noteId: string | null;
  documentId: string | null;
  completed: boolean;
  completedAt: string | null;
  notes: string | null;
}

interface SessionDto {
  id: string;
  planId: string | null;
  courseId: string | null;
  topic: string;
  durationMinutes: number;
  sourceNote: string | null;
  studiedAt: string;
}

interface FlashcardDto {
  id: string;
  courseId: string | null;
  deck: string;
  front: string;
  back: string;
  sourceCitation: string | null;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  dueAt: string;
  isDue: boolean;
  lastReviewedAt: string | null;
}

interface QuizDto {
  id: string;
  courseId: string | null;
  title: string;
  sourceCitation: string | null;
  aiGenerated: boolean;
  questions: Array<{ prompt: string; options: string[]; sourceCitation: string | null }>;
  attempts: Array<{ id: string; score: number; totalQuestions: number; submittedAt: string }>;
}

interface LearningSnapshotDto {
  plans: PlanDto[];
  courses: CourseDto[];
  sessions: SessionDto[];
  flashcards: FlashcardDto[];
  quizzes: QuizDto[];
  stats: {
    totalStudyMinutes: number;
    completedCourses: number;
    totalCourses: number;
    dueFlashcardsCount: number;
    totalFlashcards: number;
    totalQuizzes: number;
  };
  aiNote: string;
}

interface QuizResultDto {
  score: number;
  totalQuestions: number;
  review: Array<{ prompt: string; selectedIndex: number; correctIndex: number; correct: boolean }>;
}

function fmtDate(iso: string): string {
  return iso.slice(0, 10);
}

export function LearningClient({
  workspaceId,
  initialData,
}: {
  workspaceId: string;
  initialData: LearningSnapshotDto;
}) {
  const [data, setData] = React.useState<LearningSnapshotDto>(initialData);
  const [banner, setBanner] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = React.useState(false);

  // Plans / courses / sessions
  const [planTitle, setPlanTitle] = React.useState("");
  const [planSummary, setPlanSummary] = React.useState("");
  const [planTarget, setPlanTarget] = React.useState("");
  const [courseTitle, setCourseTitle] = React.useState("");
  const [courseProvider, setCourseProvider] = React.useState("");
  const [coursePlanId, setCoursePlanId] = React.useState("");
  const [sessionTopic, setSessionTopic] = React.useState("");
  const [sessionMinutes, setSessionMinutes] = React.useState("30");
  const [sessionSource, setSessionSource] = React.useState("");

  // Flashcards
  const [cardDeck, setCardDeck] = React.useState("General");
  const [cardFront, setCardFront] = React.useState("");
  const [cardBack, setCardBack] = React.useState("");
  const [cardSource, setCardSource] = React.useState("");
  const [revealedIds, setRevealedIds] = React.useState<Record<string, boolean>>({});

  // Quizzes
  const [quizTitle, setQuizTitle] = React.useState("");
  const [quizPrompt, setQuizPrompt] = React.useState("");
  const [quizOptions, setQuizOptions] = React.useState("Option A\nOption B\nOption C");
  const [quizCorrect, setQuizCorrect] = React.useState("0");
  const [quizSource, setQuizSource] = React.useState("");
  const [quizSelections, setQuizSelections] = React.useState<
    Record<string, Record<number, number>>
  >({});
  const [quizResults, setQuizResults] = React.useState<Record<string, QuizResultDto>>({});

  async function readError(res: Response): Promise<string> {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    return body?.error?.message ?? `Request failed (${res.status}).`;
  }

  async function refresh() {
    const res = await fetch(`/api/learning?workspaceId=${encodeURIComponent(workspaceId)}`);
    if (res.ok) {
      const snap = ((await res.json()) as { data: LearningSnapshotDto }).data;
      setData(snap);
    }
  }

  async function handleCreatePlan(e: React.FormEvent) {
    e.preventDefault();
    if (!planTitle.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/learning/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          title: planTitle.trim(),
          goalSummary: planSummary.trim() || null,
          targetDate: planTarget.trim() || null,
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setPlanTitle("");
      setPlanSummary("");
      setPlanTarget("");
      setBanner({ tone: "ok", text: "Learning plan saved." });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateCourse(e: React.FormEvent) {
    e.preventDefault();
    if (!courseTitle.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/learning/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          planId: coursePlanId || null,
          title: courseTitle.trim(),
          provider: courseProvider.trim() || null,
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setCourseTitle("");
      setCourseProvider("");
      setBanner({ tone: "ok", text: "Course added." });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleCourse(id: string, completed: boolean) {
    const res = await fetch(`/api/learning/courses/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId, completed }),
    });
    if (!res.ok) {
      setBanner({ tone: "err", text: await readError(res) });
      return;
    }
    await refresh();
  }

  async function handleLogSession(e: React.FormEvent) {
    e.preventDefault();
    if (!sessionTopic.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/learning/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          topic: sessionTopic.trim(),
          durationMinutes: Math.max(1, Number.parseInt(sessionMinutes, 10) || 25),
          sourceNote: sessionSource.trim() || null,
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setSessionTopic("");
      setSessionSource("");
      setBanner({ tone: "ok", text: "Study session logged." });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateFlashcard(e: React.FormEvent) {
    e.preventDefault();
    if (!cardFront.trim() || !cardBack.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/learning/flashcards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          deck: cardDeck.trim() || "General",
          front: cardFront.trim(),
          back: cardBack.trim(),
          sourceCitation: cardSource.trim() || null,
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setCardFront("");
      setCardBack("");
      setCardSource("");
      setBanner({ tone: "ok", text: "Flashcard added to SM-2 deck." });
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewFlashcard(id: string, quality: number) {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/learning/flashcards/${id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, quality }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      const updated = ((await res.json()) as { data: FlashcardDto }).data;
      setRevealedIds((prev) => ({ ...prev, [id]: false }));
      await refresh();
      setBanner({
        tone: "ok",
        text: `Scheduled next review in ${updated.intervalDays} day(s) (EF ${updated.easeFactor}).`,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateQuiz(e: React.FormEvent) {
    e.preventDefault();
    const parsedOptions = quizOptions
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!quizTitle.trim() || !quizPrompt.trim() || parsedOptions.length < 2) {
      setBanner({ tone: "err", text: "Enter a title, prompt, and at least 2 options." });
      return;
    }
    const correctIndex = Math.max(
      0,
      Math.min(parsedOptions.length - 1, Number.parseInt(quizCorrect, 10) || 0),
    );
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/learning/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          title: quizTitle.trim(),
          sourceCitation: quizSource.trim() || null,
          questions: [
            {
              prompt: quizPrompt.trim(),
              options: parsedOptions,
              correctIndex,
              sourceCitation: quizSource.trim() || null,
            },
          ],
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setQuizTitle("");
      setQuizPrompt("");
      setQuizSource("");
      setBanner({ tone: "ok", text: "Quiz created." });
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitQuiz(quiz: QuizDto) {
    const selected = quizSelections[quiz.id] ?? {};
    const answers = quiz.questions.map((_, i) => selected[i] ?? 0);
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/learning/quizzes/${quiz.id}/attempt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, answers }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      const result = ((await res.json()) as { data: QuizResultDto }).data;
      setQuizResults((prev) => ({ ...prev, [quiz.id]: result }));
      await refresh();
      setBanner({
        tone: "ok",
        text: `Quiz graded: ${result.score}/${result.totalQuestions}.`,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Learning
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Private study plans, courses, SM-2 spaced-repetition flashcards, and server-graded
            quizzes.
          </p>
        </div>
        <StatusBadge tone="healthy" label="Offline SM-2 active" />
      </div>

      <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        <strong className="text-[var(--text-primary)]">Private to your account:</strong>{" "}
        {data.aiNote}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              Study minutes
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">{data.stats.totalStudyMinutes}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              Courses completed
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {data.stats.completedCourses}/{data.stats.totalCourses}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Flashcards due
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">{data.stats.dueFlashcardsCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Quizzes
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">{data.stats.totalQuizzes}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {banner ? (
        <div
          role={banner.tone === "err" ? "alert" : "status"}
          className={
            banner.tone === "err"
              ? "rounded-[var(--radius-md)] border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
              : "rounded-[var(--radius-md)] border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
          }
        >
          {banner.text}
        </div>
      ) : null}

      <Tabs defaultValue="plans" className="space-y-5">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 sm:w-fit">
          <TabsTrigger value="plans" className="gap-1.5">
            <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
            Plans & Courses
          </TabsTrigger>
          <TabsTrigger value="flashcards" className="gap-1.5">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            Flashcards (SM-2)
          </TabsTrigger>
          <TabsTrigger value="quizzes" className="gap-1.5">
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            Quizzes
          </TabsTrigger>
        </TabsList>

        {/* PLANS, COURSES & SESSIONS */}
        <TabsContent value="plans" className="space-y-5">
          <div className="grid gap-5 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Learning plans</CardTitle>
                <CardDescription>Define goals and target completion dates.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={handleCreatePlan} className="grid gap-2.5">
                  <div>
                    <Label htmlFor="plan-title">Plan title</Label>
                    <Input
                      id="plan-title"
                      value={planTitle}
                      onChange={(e) => setPlanTitle(e.target.value)}
                      placeholder="PostgreSQL Internals"
                      required
                    />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      aria-label="Plan goal summary"
                      value={planSummary}
                      onChange={(e) => setPlanSummary(e.target.value)}
                      placeholder="Goal summary (optional)"
                    />
                    <Input
                      aria-label="Plan target date"
                      type="date"
                      value={planTarget}
                      onChange={(e) => setPlanTarget(e.target.value)}
                    />
                  </div>
                  <Button type="submit" size="sm" disabled={busy} className="w-fit">
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add plan
                  </Button>
                </form>
                <ul className="space-y-2">
                  {data.plans.map((p) => (
                    <li
                      key={p.id}
                      className="rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-[var(--text-primary)]">{p.title}</span>
                        <Badge variant="neutral">{p.status}</Badge>
                      </div>
                      {p.goalSummary ? (
                        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                          {p.goalSummary}
                        </p>
                      ) : null}
                      {p.targetDate ? (
                        <p className="mt-0.5 font-mono text-[11px] text-[var(--text-tertiary)]">
                          Target {fmtDate(p.targetDate)}
                        </p>
                      ) : null}
                    </li>
                  ))}
                  {data.plans.length === 0 ? (
                    <li className="text-xs text-[var(--text-secondary)]">No plans yet.</li>
                  ) : null}
                </ul>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Courses & resources</CardTitle>
                <CardDescription>Track completion and link to your active plans.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={handleCreateCourse} className="grid gap-2.5">
                  <div>
                    <Label htmlFor="course-title">Course title</Label>
                    <Input
                      id="course-title"
                      value={courseTitle}
                      onChange={(e) => setCourseTitle(e.target.value)}
                      placeholder="Indexing & Query Plans"
                      required
                    />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      aria-label="Course provider"
                      value={courseProvider}
                      onChange={(e) => setCourseProvider(e.target.value)}
                      placeholder="Provider / book (optional)"
                    />
                    <select
                      aria-label="Linked learning plan"
                      value={coursePlanId}
                      onChange={(e) => setCoursePlanId(e.target.value)}
                      className="h-9 w-full min-w-0 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm text-[var(--text-primary)]"
                    >
                      <option value="">No plan link</option>
                      {data.plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Button type="submit" size="sm" disabled={busy} className="w-fit">
                    Add course
                  </Button>
                </form>
                <ul className="space-y-2">
                  {data.courses.map((c) => (
                    <li
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                    >
                      <div className="flex items-center gap-2">
                        <Checkbox
                          id={`course-${c.id}`}
                          checked={c.completed}
                          onCheckedChange={(checked) => handleToggleCourse(c.id, checked === true)}
                        />
                        <label
                          htmlFor={`course-${c.id}`}
                          className={
                            c.completed
                              ? "text-[var(--text-tertiary)] line-through"
                              : "font-medium text-[var(--text-primary)]"
                          }
                        >
                          {c.title}
                        </label>
                      </div>
                      {c.provider ? <Badge variant="neutral">{c.provider}</Badge> : null}
                    </li>
                  ))}
                  {data.courses.length === 0 ? (
                    <li className="text-xs text-[var(--text-secondary)]">No courses yet.</li>
                  ) : null}
                </ul>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Study sessions</CardTitle>
              <CardDescription>Log focused study blocks and source references.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                onSubmit={handleLogSession}
                className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
              >
                <Input
                  aria-label="Study topic"
                  value={sessionTopic}
                  onChange={(e) => setSessionTopic(e.target.value)}
                  placeholder="B-Tree page splits"
                  required
                />
                <Input
                  aria-label="Duration minutes"
                  type="number"
                  min={1}
                  max={1440}
                  value={sessionMinutes}
                  onChange={(e) => setSessionMinutes(e.target.value)}
                  required
                />
                <Input
                  aria-label="Source note"
                  value={sessionSource}
                  onChange={(e) => setSessionSource(e.target.value)}
                  placeholder="Citation / chapter (optional)"
                />
                <Button type="submit" size="sm" disabled={busy}>
                  Log session
                </Button>
              </form>
              <ul className="space-y-1.5">
                {data.sessions.map((s) => (
                  <li
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                  >
                    <span>
                      <strong className="text-[var(--text-primary)]">{s.topic}</strong>
                      {s.sourceNote ? (
                        <span className="ml-2 text-xs text-[var(--text-secondary)]">
                          ({s.sourceNote})
                        </span>
                      ) : null}
                    </span>
                    <span className="font-mono text-xs text-[var(--text-secondary)]">
                      {s.durationMinutes} min · {fmtDate(s.studiedAt)}
                    </span>
                  </li>
                ))}
                {data.sessions.length === 0 ? (
                  <li className="text-xs text-[var(--text-secondary)]">No study sessions yet.</li>
                ) : null}
              </ul>
            </CardContent>
          </Card>
        </TabsContent>

        {/* FLASHCARDS (SM-2) */}
        <TabsContent value="flashcards" className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add flashcard</CardTitle>
              <CardDescription>
                Uses deterministic SuperMemo-2 (SM-2) scheduling. Attach citations to verify source
                material.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleCreateFlashcard}
                className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
              >
                <div className="space-y-1">
                  <Label htmlFor="fc-deck">Deck</Label>
                  <Input
                    id="fc-deck"
                    value={cardDeck}
                    onChange={(e) => setCardDeck(e.target.value)}
                    placeholder="General"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="fc-front">Front (prompt)</Label>
                  <Input
                    id="fc-front"
                    value={cardFront}
                    onChange={(e) => setCardFront(e.target.value)}
                    placeholder="What is MVCC?"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="fc-back">Back (answer)</Label>
                  <Input
                    id="fc-back"
                    value={cardBack}
                    onChange={(e) => setCardBack(e.target.value)}
                    placeholder="Multi-Version Concurrency Control"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="fc-source">Citation (optional)</Label>
                  <div className="flex gap-2">
                    <Input
                      id="fc-source"
                      value={cardSource}
                      onChange={(e) => setCardSource(e.target.value)}
                      placeholder="Docs ch. 13"
                    />
                    <Button type="submit" disabled={busy} className="shrink-0">
                      Add card
                    </Button>
                  </div>
                </div>
              </form>
            </CardContent>
          </Card>

          <div className="grid gap-3 md:grid-cols-2">
            {data.flashcards.map((card) => {
              const revealed = Boolean(revealedIds[card.id]);
              return (
                <Card key={card.id} role="article" aria-label={card.front}>
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="neutral">{card.deck}</Badge>
                      <StatusBadge
                        tone={card.isDue ? "warning" : "healthy"}
                        label={card.isDue ? "Due now" : `Next in ${card.intervalDays}d`}
                      />
                    </div>
                    <CardTitle className="pt-1 text-base">{card.front}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {revealed ? (
                      <>
                        <div className="rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-sm text-[var(--text-primary)]">
                          <p>{card.back}</p>
                          {card.sourceCitation ? (
                            <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                              Source: {card.sourceCitation}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={busy}
                            onClick={() => handleReviewFlashcard(card.id, 1)}
                          >
                            Again
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={busy}
                            onClick={() => handleReviewFlashcard(card.id, 3)}
                          >
                            Hard
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy}
                            onClick={() => handleReviewFlashcard(card.id, 4)}
                          >
                            Good
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={busy}
                            onClick={() => handleReviewFlashcard(card.id, 5)}
                          >
                            Easy
                          </Button>
                        </div>
                      </>
                    ) : (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setRevealedIds((prev) => ({ ...prev, [card.id]: true }))}
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Show answer
                      </Button>
                    )}
                    <p className="font-mono text-[11px] text-[var(--text-tertiary)]">
                      EF {card.easeFactor} · Reps {card.repetitions} · Interval {card.intervalDays}d
                      · Due {fmtDate(card.dueAt)}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
            {data.flashcards.length === 0 ? (
              <Card className="md:col-span-2">
                <CardContent className="py-8 text-center text-sm text-[var(--text-secondary)]">
                  No flashcards yet. Create one above to begin SM-2 spaced repetition.
                </CardContent>
              </Card>
            ) : null}
          </div>
        </TabsContent>

        {/* QUIZZES */}
        <TabsContent value="quizzes" className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Create quiz</CardTitle>
              <CardDescription>
                Quizzes are graded server-side; correct answers are never exposed before submission.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateQuiz} className="grid gap-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="quiz-title">Quiz title</Label>
                    <Input
                      id="quiz-title"
                      value={quizTitle}
                      onChange={(e) => setQuizTitle(e.target.value)}
                      placeholder="Indexing Check"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="quiz-source">Source citation (optional)</Label>
                    <Input
                      id="quiz-source"
                      value={quizSource}
                      onChange={(e) => setQuizSource(e.target.value)}
                      placeholder="PostgreSQL Docs §11"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="quiz-prompt">Question prompt</Label>
                  <Input
                    id="quiz-prompt"
                    value={quizPrompt}
                    onChange={(e) => setQuizPrompt(e.target.value)}
                    placeholder="Which index type is default in PostgreSQL?"
                    required
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="quiz-options">Options (one per line)</Label>
                    <textarea
                      id="quiz-options"
                      rows={3}
                      value={quizOptions}
                      onChange={(e) => setQuizOptions(e.target.value)}
                      className="w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] p-2.5 text-sm text-[var(--text-primary)]"
                    />
                  </div>
                  <div className="flex flex-col justify-between gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="quiz-correct">Correct option index (0-based)</Label>
                      <Input
                        id="quiz-correct"
                        type="number"
                        min={0}
                        max={5}
                        value={quizCorrect}
                        onChange={(e) => setQuizCorrect(e.target.value)}
                      />
                    </div>
                    <Button type="submit" disabled={busy} className="w-fit">
                      Create quiz
                    </Button>
                  </div>
                </div>
              </form>
            </CardContent>
          </Card>

          <div className="grid gap-4">
            {data.quizzes.map((quiz) => {
              const result = quizResults[quiz.id];
              return (
                <Card key={quiz.id} role="article" aria-label={quiz.title}>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-base">{quiz.title}</CardTitle>
                        {quiz.sourceCitation ? (
                          <CardDescription>Source: {quiz.sourceCitation}</CardDescription>
                        ) : null}
                      </div>
                      {quiz.attempts[0] ? (
                        <Badge variant="neutral">
                          Last score: {quiz.attempts[0].score}/{quiz.attempts[0].totalQuestions}
                        </Badge>
                      ) : null}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {quiz.questions.map((q, qIdx) => (
                      <fieldset key={qIdx} className="space-y-2">
                        <legend className="text-sm font-medium text-[var(--text-primary)]">
                          {qIdx + 1}. {q.prompt}
                        </legend>
                        <div className="grid gap-1.5">
                          {q.options.map((opt, optIdx) => {
                            const checked = (quizSelections[quiz.id]?.[qIdx] ?? 0) === optIdx;
                            return (
                              <label
                                key={optIdx}
                                className="flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-1.5 text-sm"
                              >
                                <input
                                  type="radio"
                                  name={`quiz-${quiz.id}-q-${qIdx}`}
                                  checked={checked}
                                  onChange={() =>
                                    setQuizSelections((prev) => ({
                                      ...prev,
                                      [quiz.id]: { ...(prev[quiz.id] ?? {}), [qIdx]: optIdx },
                                    }))
                                  }
                                />
                                <span>{opt}</span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>
                    ))}
                    <div className="flex flex-wrap items-center gap-3">
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleSubmitQuiz(quiz)}
                      >
                        Submit attempt
                      </Button>
                      {result ? (
                        <StatusBadge
                          tone={result.score === result.totalQuestions ? "healthy" : "warning"}
                          label={`Scored ${result.score}/${result.totalQuestions}`}
                        />
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
            {data.quizzes.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center text-sm text-[var(--text-secondary)]">
                  No quizzes yet.
                </CardContent>
              </Card>
            ) : null}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
