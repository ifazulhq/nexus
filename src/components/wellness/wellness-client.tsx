"use client";

import * as React from "react";
import { Activity, CalendarClock, Droplets, Moon, Plus, Target, Utensils } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/shared/status-badge";

type WorkoutIntensity = "LOW" | "MODERATE" | "HIGH";
type MealType = "BREAKFAST" | "LUNCH" | "DINNER" | "SNACK";
type WellnessGoalMetric =
  "WORKOUT_MINUTES_WEEKLY" | "SLEEP_HOURS_DAILY" | "WATER_ML_DAILY" | "CUSTOM";

interface WellnessSnapshotDto {
  workouts: Array<{
    id: string;
    activityType: string;
    durationMinutes: number;
    intensity: WorkoutIntensity;
    notes: string | null;
    source: string;
    loggedAt: string;
  }>;
  sleepLogs: Array<{
    id: string;
    hours: string;
    quality: number;
    notes: string | null;
    source: string;
    loggedForDate: string;
  }>;
  waterLogs: Array<{
    id: string;
    amountMl: number;
    source: string;
    loggedAt: string;
  }>;
  meals: Array<{
    id: string;
    mealType: MealType;
    description: string;
    notes: string | null;
    source: string;
    loggedForDate: string;
  }>;
  goals: Array<{
    id: string;
    metric: WellnessGoalMetric;
    title: string;
    targetValue: string;
    unit: string;
    active: boolean;
  }>;
  appointments: Array<{
    id: string;
    title: string;
    providerLabel: string | null;
    scheduledAt: string;
    timezone: string;
    notes: string | null;
    source: string;
  }>;
  trends: {
    workoutMinutes7d: number;
    avgSleepHours7d: number | null;
    waterMlToday: number;
    activeGoalsCount: number;
  };
  disclaimers: {
    nonDiagnostic: string;
    healthIntegrations: string;
  };
}

function fmtDate(iso: string): string {
  return iso.slice(0, 10);
}

export function WellnessClient({
  workspaceId,
  initialData,
}: {
  workspaceId: string;
  initialData: WellnessSnapshotDto;
}) {
  const [data, setData] = React.useState<WellnessSnapshotDto>(initialData);
  const [banner, setBanner] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = React.useState(false);

  // Forms
  const [activityType, setActivityType] = React.useState("");
  const [workoutMinutes, setWorkoutMinutes] = React.useState("30");
  const [workoutIntensity, setWorkoutIntensity] = React.useState<WorkoutIntensity>("MODERATE");
  const [waterMl, setWaterMl] = React.useState("250");
  const [sleepHours, setSleepHours] = React.useState("7.5");
  const [sleepQuality, setSleepQuality] = React.useState("4");
  const [mealType, setMealType] = React.useState<MealType>("LUNCH");
  const [mealDesc, setMealDesc] = React.useState("");
  const [goalMetric, setGoalMetric] = React.useState<WellnessGoalMetric>("WATER_ML_DAILY");
  const [goalTitle, setGoalTitle] = React.useState("");
  const [goalTarget, setGoalTarget] = React.useState("2000");
  const [goalUnit, setGoalUnit] = React.useState("ml");
  const [apptTitle, setApptTitle] = React.useState("");
  const [apptProvider, setApptProvider] = React.useState("");
  const [apptWhen, setApptWhen] = React.useState("2027-02-10T10:00");
  const [apptTz, setApptTz] = React.useState("UTC");

  async function readError(res: Response): Promise<string> {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    return body?.error?.message ?? `Request failed (${res.status}).`;
  }

  async function refresh() {
    const res = await fetch(`/api/wellness?workspaceId=${encodeURIComponent(workspaceId)}`);
    if (res.ok) {
      const snap = ((await res.json()) as { data: WellnessSnapshotDto }).data;
      setData(snap);
    }
  }

  async function handleAddWorkout(e: React.FormEvent) {
    e.preventDefault();
    if (!activityType.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/wellness/workouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          activityType: activityType.trim(),
          durationMinutes: Math.max(1, Number.parseInt(workoutMinutes, 10) || 30),
          intensity: workoutIntensity,
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setActivityType("");
      setBanner({ tone: "ok", text: "Workout logged (user_entered)." });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddWater(amount: number) {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/wellness/water", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, amountMl: Math.max(50, amount) }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setBanner({ tone: "ok", text: `Logged ${amount} ml water (user_entered).` });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddSleep(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/wellness/sleep", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          hours: Number.parseFloat(sleepHours) || 7.5,
          quality: Math.max(1, Math.min(5, Number.parseInt(sleepQuality, 10) || 3)),
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setBanner({ tone: "ok", text: "Sleep log saved (user_entered)." });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddMeal(e: React.FormEvent) {
    e.preventDefault();
    if (!mealDesc.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/wellness/meals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, mealType, description: mealDesc.trim() }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setMealDesc("");
      setBanner({ tone: "ok", text: "Meal note saved (user_entered)." });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddGoal(e: React.FormEvent) {
    e.preventDefault();
    if (!goalTitle.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/wellness/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          metric: goalMetric,
          title: goalTitle.trim(),
          targetValue: Number.parseFloat(goalTarget) || 1,
          unit: goalUnit.trim() || "units",
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setGoalTitle("");
      setBanner({ tone: "ok", text: "Wellness goal saved." });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddAppointment(e: React.FormEvent) {
    e.preventDefault();
    if (!apptTitle.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/wellness/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          title: apptTitle.trim(),
          providerLabel: apptProvider.trim() || null,
          scheduledAt: apptWhen,
          timezone: apptTz.trim() || "UTC",
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setApptTitle("");
      setApptProvider("");
      setBanner({ tone: "ok", text: "Appointment reminder saved." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Wellness
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Private-by-default personal tracking for movement, sleep, hydration, meals, and
            appointments.
          </p>
        </div>
        <StatusBadge tone="neutral" label="Health sync not configured" />
      </div>

      <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        <p>
          <strong className="text-[var(--text-primary)]">Non-diagnostic notice:</strong>{" "}
          {data.disclaimers.nonDiagnostic}
        </p>
        <p>
          <strong className="text-[var(--text-primary)]">Private isolation:</strong> Even admins in
          a Shared workspace cannot access your wellness logs. {data.disclaimers.healthIntegrations}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              7-day workout
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {data.trends.workoutMinutes7d} min
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              7-day avg sleep
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {data.trends.avgSleepHours7d !== null ? `${data.trends.avgSleepHours7d} hrs` : "—"}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Droplets className="h-3.5 w-3.5" aria-hidden="true" />
              Today&apos;s water
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">{data.trends.waterMlToday} ml</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Target className="h-3.5 w-3.5" aria-hidden="true" />
              Active goals
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">{data.trends.activeGoalsCount}</CardTitle>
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

      <Tabs defaultValue="activity" className="space-y-5">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 sm:w-fit">
          <TabsTrigger value="activity" className="gap-1.5">
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            Activity & Hydration
          </TabsTrigger>
          <TabsTrigger value="sleep" className="gap-1.5">
            <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            Sleep & Meals
          </TabsTrigger>
          <TabsTrigger value="goals" className="gap-1.5">
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            Goals & Appointments
          </TabsTrigger>
        </TabsList>

        {/* ACTIVITY & HYDRATION */}
        <TabsContent value="activity" className="grid gap-5 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Workout log</CardTitle>
              <CardDescription>All entries are clearly labelled user_entered.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddWorkout} className="grid gap-2.5 sm:grid-cols-2">
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="workout-type">Activity</Label>
                  <Input
                    id="workout-type"
                    value={activityType}
                    onChange={(e) => setActivityType(e.target.value)}
                    placeholder="Morning run"
                    required
                  />
                </div>
                <Input
                  aria-label="Workout duration minutes"
                  type="number"
                  min={1}
                  max={1440}
                  value={workoutMinutes}
                  onChange={(e) => setWorkoutMinutes(e.target.value)}
                />
                <select
                  aria-label="Workout intensity"
                  value={workoutIntensity}
                  onChange={(e) => setWorkoutIntensity(e.target.value as WorkoutIntensity)}
                  className="h-9 w-full min-w-0 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm text-[var(--text-primary)]"
                >
                  <option value="LOW">Low</option>
                  <option value="MODERATE">Moderate</option>
                  <option value="HIGH">High</option>
                </select>
                <Button type="submit" size="sm" disabled={busy} className="sm:col-span-2 sm:w-fit">
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Log workout
                </Button>
              </form>
              <ul className="space-y-2">
                {data.workouts.map((w) => (
                  <li
                    key={w.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                  >
                    <span className="font-medium text-[var(--text-primary)]">{w.activityType}</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs text-[var(--text-secondary)]">
                        {w.durationMinutes} min · {w.intensity}
                      </span>
                      <Badge variant="neutral">{w.source}</Badge>
                    </div>
                  </li>
                ))}
                {data.workouts.length === 0 ? (
                  <li className="text-xs text-[var(--text-secondary)]">No workouts logged yet.</li>
                ) : null}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5 text-base">
                <Droplets className="h-4 w-4" aria-hidden="true" />
                Water intake
              </CardTitle>
              <CardDescription>Quick log hydration amounts in milliliters.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => handleAddWater(250)}
                >
                  +250 ml
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => handleAddWater(500)}
                >
                  +500 ml
                </Button>
                <Input
                  aria-label="Custom water ml"
                  type="number"
                  min={50}
                  max={10000}
                  className="w-24"
                  value={waterMl}
                  onChange={(e) => setWaterMl(e.target.value)}
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => handleAddWater(Number.parseInt(waterMl, 10) || 250)}
                >
                  Log water
                </Button>
              </div>
              <ul className="space-y-1.5">
                {data.waterLogs.slice(0, 10).map((w) => (
                  <li
                    key={w.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                  >
                    <span className="font-mono">{w.amountMl} ml</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-[var(--text-secondary)]">
                        {fmtDate(w.loggedAt)}
                      </span>
                      <Badge variant="neutral">{w.source}</Badge>
                    </div>
                  </li>
                ))}
                {data.waterLogs.length === 0 ? (
                  <li className="text-xs text-[var(--text-secondary)]">No water logged yet.</li>
                ) : null}
              </ul>
            </CardContent>
          </Card>
        </TabsContent>

        {/* SLEEP & MEALS */}
        <TabsContent value="sleep" className="grid gap-5 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Sleep log</CardTitle>
              <CardDescription>Self-reported hours and subjective quality (1–5).</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddSleep} className="grid gap-2.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="sleep-hours">Hours slept</Label>
                  <Input
                    id="sleep-hours"
                    type="number"
                    step="0.5"
                    min={0.5}
                    max={24}
                    value={sleepHours}
                    onChange={(e) => setSleepHours(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="sleep-quality">Quality (1–5)</Label>
                  <Input
                    id="sleep-quality"
                    type="number"
                    min={1}
                    max={5}
                    value={sleepQuality}
                    onChange={(e) => setSleepQuality(e.target.value)}
                  />
                </div>
                <Button type="submit" size="sm" disabled={busy} className="sm:col-span-2 sm:w-fit">
                  Log sleep
                </Button>
              </form>
              <ul className="space-y-1.5">
                {data.sleepLogs.map((s) => (
                  <li
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                  >
                    <span>
                      <strong>{s.hours} hrs</strong> · Quality {s.quality}/5
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-[var(--text-secondary)]">
                        {fmtDate(s.loggedForDate)}
                      </span>
                      <Badge variant="neutral">{s.source}</Badge>
                    </div>
                  </li>
                ))}
                {data.sleepLogs.length === 0 ? (
                  <li className="text-xs text-[var(--text-secondary)]">No sleep entries yet.</li>
                ) : null}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5 text-base">
                <Utensils className="h-4 w-4" aria-hidden="true" />
                Meal notes
              </CardTitle>
              <CardDescription>Simple non-clinical meal notes and planning.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddMeal} className="grid gap-2.5 sm:grid-cols-3">
                <select
                  aria-label="Meal type"
                  value={mealType}
                  onChange={(e) => setMealType(e.target.value as MealType)}
                  className="h-9 w-full min-w-0 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm text-[var(--text-primary)]"
                >
                  <option value="BREAKFAST">Breakfast</option>
                  <option value="LUNCH">Lunch</option>
                  <option value="DINNER">Dinner</option>
                  <option value="SNACK">Snack</option>
                </select>
                <Input
                  aria-label="Meal description"
                  className="sm:col-span-2"
                  placeholder="Oatmeal with berries"
                  value={mealDesc}
                  onChange={(e) => setMealDesc(e.target.value)}
                  required
                />
                <Button type="submit" size="sm" disabled={busy} className="sm:col-span-3 sm:w-fit">
                  Save meal
                </Button>
              </form>
              <ul className="space-y-1.5">
                {data.meals.map((m) => (
                  <li
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                  >
                    <span>
                      <strong className="text-xs uppercase text-[var(--text-secondary)]">
                        {m.mealType}
                      </strong>{" "}
                      {m.description}
                    </span>
                    <Badge variant="neutral">{m.source}</Badge>
                  </li>
                ))}
                {data.meals.length === 0 ? (
                  <li className="text-xs text-[var(--text-secondary)]">No meal notes yet.</li>
                ) : null}
              </ul>
            </CardContent>
          </Card>
        </TabsContent>

        {/* GOALS & APPOINTMENTS */}
        <TabsContent value="goals" className="grid gap-5 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Wellness goals</CardTitle>
              <CardDescription>Personal targets tracked without medical claims.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddGoal} className="grid gap-2.5 sm:grid-cols-2">
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="wgoal-title">Goal title</Label>
                  <Input
                    id="wgoal-title"
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                    placeholder="Daily hydration"
                    required
                  />
                </div>
                <select
                  aria-label="Wellness goal metric"
                  value={goalMetric}
                  onChange={(e) => setGoalMetric(e.target.value as WellnessGoalMetric)}
                  className="h-9 w-full min-w-0 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm text-[var(--text-primary)]"
                >
                  <option value="WATER_ML_DAILY">Daily water (ml)</option>
                  <option value="SLEEP_HOURS_DAILY">Daily sleep (hrs)</option>
                  <option value="WORKOUT_MINUTES_WEEKLY">Weekly workout (min)</option>
                  <option value="CUSTOM">Custom</option>
                </select>
                <div className="flex gap-2">
                  <Input
                    aria-label="Goal target value"
                    type="number"
                    min={1}
                    value={goalTarget}
                    onChange={(e) => setGoalTarget(e.target.value)}
                  />
                  <Input
                    aria-label="Goal unit"
                    className="w-20"
                    value={goalUnit}
                    onChange={(e) => setGoalUnit(e.target.value)}
                  />
                </div>
                <Button type="submit" size="sm" disabled={busy} className="sm:col-span-2 sm:w-fit">
                  Add goal
                </Button>
              </form>
              <ul className="space-y-1.5">
                {data.goals.map((g) => (
                  <li
                    key={g.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                  >
                    <span className="font-medium text-[var(--text-primary)]">{g.title}</span>
                    <Badge variant="neutral">
                      {g.targetValue} {g.unit}
                    </Badge>
                  </li>
                ))}
                {data.goals.length === 0 ? (
                  <li className="text-xs text-[var(--text-secondary)]">No goals set yet.</li>
                ) : null}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Appointment reminders</CardTitle>
              <CardDescription>Timezone-aware personal reminders (private).</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddAppointment} className="grid gap-2.5 sm:grid-cols-2">
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="appt-title">Appointment title</Label>
                  <Input
                    id="appt-title"
                    value={apptTitle}
                    onChange={(e) => setApptTitle(e.target.value)}
                    placeholder="Dental checkup"
                    required
                  />
                </div>
                <Input
                  aria-label="Provider label"
                  placeholder="Clinic / provider (optional)"
                  value={apptProvider}
                  onChange={(e) => setApptProvider(e.target.value)}
                />
                <Input
                  aria-label="Appointment timezone"
                  placeholder="UTC"
                  value={apptTz}
                  onChange={(e) => setApptTz(e.target.value)}
                />
                <Input
                  aria-label="Appointment date and time"
                  type="datetime-local"
                  className="sm:col-span-2"
                  value={apptWhen}
                  onChange={(e) => setApptWhen(e.target.value)}
                  required
                />
                <Button type="submit" size="sm" disabled={busy} className="sm:col-span-2 sm:w-fit">
                  Add appointment
                </Button>
              </form>
              <ul className="space-y-1.5">
                {data.appointments.map((a) => (
                  <li
                    key={a.id}
                    className="rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-[var(--text-primary)]">{a.title}</span>
                      <Badge variant="neutral">{a.timezone}</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {a.scheduledAt.slice(0, 16).replace("T", " ")} UTC
                      {a.providerLabel ? ` · ${a.providerLabel}` : ""}
                    </p>
                  </li>
                ))}
                {data.appointments.length === 0 ? (
                  <li className="text-xs text-[var(--text-secondary)]">
                    No appointments recorded yet.
                  </li>
                ) : null}
              </ul>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
