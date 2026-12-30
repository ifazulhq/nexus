"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, Lock, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AVAILABLE_MODULES, DATE_FORMATS, INITIAL_WIDGET_IDS } from "@/domains/identity/schemas";

const MODULE_LABELS: Record<(typeof AVAILABLE_MODULES)[number], { title: string; phase: string }> =
  {
    dashboard: { title: "Home Dashboard", phase: "Phase A6" },
    intelligence: { title: "AI Intelligence", phase: "Phase B4" },
    schedule: { title: "Schedule & Calendar", phase: "Phase A4" },
    goals_tasks: { title: "Goals, Tasks & Habits", phase: "Phase A3" },
    finance: { title: "Finance & Budgets", phase: "Phase B1" },
    knowledge: { title: "Knowledge & Notes", phase: "Phase A5" },
    actions: { title: "Actions & Workflows", phase: "Phase C2" },
    shopping: { title: "Shopping", phase: "Phase D2" },
    travel: { title: "Travel", phase: "Phase D3" },
    home: { title: "Home & Household", phase: "Phase D3" },
    life_admin: { title: "Life Admin", phase: "Phase D3" },
    learning: { title: "Learning", phase: "Phase D4" },
    wellness: { title: "Wellness", phase: "Phase D4" },
  };

const WIDGET_LABELS: Record<(typeof INITIAL_WIDGET_IDS)[number], string> = {
  daily_briefing: "Daily briefing",
  agenda: "Agenda & next event",
  priority_tasks: "Priority tasks",
  overdue_tasks: "Overdue tasks",
  goal_progress: "Goal progress",
  habit_tracker: "Habit tracker",
  recent_notes: "Recent notes",
  notifications: "Notifications",
  recent_activity: "Recent activity",
  quick_actions: "Quick actions",
};

const COMMON_TIMEZONES = [
  "UTC",
  "Asia/Kolkata",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Asia/Tokyo",
  "Asia/Singapore",
  "Australia/Sydney",
];

const STEP_TITLES = [
  "Welcome",
  "Account",
  "Preferences",
  "Modules",
  "Widgets",
  "Integrations",
  "AI & Privacy",
  "Assistant",
  "Finish",
] as const;

interface OnboardingWizardProps {
  initialEmail: string;
  initialDisplayName: string;
  initialLocale: string;
  initialTimezone: string;
  initialDateFormat: (typeof DATE_FORMATS)[number];
  initialTimeFormat: "HOUR_12" | "HOUR_24";
  initialWeekStart: "MONDAY" | "SUNDAY" | "SATURDAY";
  initialSelectedModules: string[];
  initialWidgets: string[];
  aiConfigured: boolean;
}

export function OnboardingWizard(props: OnboardingWizardProps) {
  const router = useRouter();
  const [step, setStep] = React.useState(0);
  const [displayName, setDisplayName] = React.useState(props.initialDisplayName);
  const [locale, setLocale] = React.useState(props.initialLocale);
  const [timezone, setTimezone] = React.useState(props.initialTimezone);
  const [dateFormat, setDateFormat] = React.useState<(typeof DATE_FORMATS)[number]>(
    props.initialDateFormat,
  );
  const [timeFormat, setTimeFormat] = React.useState<"HOUR_12" | "HOUR_24">(
    props.initialTimeFormat,
  );
  const [weekStart, setWeekStart] = React.useState<"MONDAY" | "SUNDAY" | "SATURDAY">(
    props.initialWeekStart,
  );
  const [selectedModules, setSelectedModules] = React.useState<string[]>(
    props.initialSelectedModules.length > 0
      ? props.initialSelectedModules
      : ["dashboard", "schedule", "goals_tasks", "knowledge"],
  );
  const [initialWidgets, setInitialWidgets] = React.useState<string[]>(
    props.initialWidgets.length > 0
      ? props.initialWidgets
      : ["daily_briefing", "agenda", "priority_tasks", "goal_progress", "quick_actions"],
  );
  const [aiMemoryAcknowledged, setAiMemoryAcknowledged] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);

  // Detect browser timezone once on mount if profile is still default UTC
  React.useEffect(() => {
    if (props.initialTimezone === "UTC") {
      try {
        const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (detected) setTimezone(detected);
      } catch {
        // Keep UTC fallback
      }
    }
  }, [props.initialTimezone]);

  const timezoneOptions = React.useMemo(() => {
    return COMMON_TIMEZONES.includes(timezone) ? COMMON_TIMEZONES : [timezone, ...COMMON_TIMEZONES];
  }, [timezone]);

  function toggleItem(list: string[], value: string, setter: (next: string[]) => void) {
    if (list.includes(value)) {
      setter(list.filter((item) => item !== value));
    } else {
      setter([...list, value]);
    }
  }

  function handleNext() {
    setError(null);
    if (step === 2 && displayName.trim().length === 0) {
      setError("Please enter a display name before continuing.");
      return;
    }
    if (step === 6 && !aiMemoryAcknowledged) {
      setError("Please acknowledge how NEXUS handles AI memory and permissions to continue.");
      return;
    }
    setStep((prev) => Math.min(prev + 1, STEP_TITLES.length - 1));
  }

  async function handleFinish() {
    setError(null);
    setIsSaving(true);
    try {
      const response = await fetch("/api/me/onboarding", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: displayName.trim(),
          locale,
          timezone,
          dateFormat,
          timeFormat,
          weekStart,
          selectedModules,
          initialWidgets,
          aiMemoryAcknowledged,
        }),
      });
      const json = await response.json();
      if (!response.ok) {
        setError(json?.error?.message ?? "Unable to save onboarding preferences.");
        setIsSaving(false);
        return;
      }
      router.push("/overview");
      router.refresh();
    } catch {
      setError("Network error while saving onboarding preferences.");
      setIsSaving(false);
    }
  }

  const progressPercent = Math.round(((step + 1) / STEP_TITLES.length) * 100);

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:py-14">
      <div className="mb-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--accent-solid)]">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="text-base font-semibold text-[var(--text-primary)]">NEXUS Setup</span>
        </div>
        <span className="text-xs font-medium text-[var(--text-secondary)] tabular-nums">
          Step {step + 1} of {STEP_TITLES.length} · {STEP_TITLES[step]}
        </span>
      </div>

      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progressPercent}
        aria-label="Onboarding progress"
        className="mb-6 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]"
      >
        <div
          className="h-full rounded-full bg-[var(--accent-solid)] transition-all duration-200"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      <Card className="shadow-[var(--shadow-sm)]">
        <CardHeader>
          <CardTitle className="text-xl">
            {step === 0 && "Welcome to NEXUS"}
            {step === 1 && "Your private account is ready"}
            {step === 2 && "Personalize your locale & time"}
            {step === 3 && "Choose the modules you care about"}
            {step === 4 && "Pick your starting dashboard widgets"}
            {step === 5 && "Optional integrations"}
            {step === 6 && "AI memory & permissions"}
            {step === 7 && "Your assistant, on your terms"}
            {step === 8 && "Review and enter NEXUS"}
          </CardTitle>
          <CardDescription>
            {step === 0 &&
              "A unified, privacy-conscious workspace for productivity, schedule, knowledge, finance, and everyday responsibilities."}
            {step === 1 &&
              "A private personal workspace has been automatically provisioned for your account."}
            {step === 2 &&
              "These preferences drive date formatting, timezone-aware schedules, and calendar week boundaries."}
            {step === 3 &&
              "All selections can be changed later. Modules arrive progressively across Releases A–E."}
            {step === 4 &&
              "Your Home Dashboard (Phase A6) will initialize with these widgets—using only real saved records."}
            {step === 5 &&
              "Integrations are never required to use NEXUS. You can skip this step and connect providers later."}
            {step === 6 &&
              "NEXUS separates suggestions from actions. Review how your privacy and approvals work."}
            {step === 7 &&
              "NEXUS is AI-native, not AI-dependent. Core modules stay fully functional when AI is unconfigured."}
            {step === 8 && "Confirm your setup choices to complete onboarding."}
          </CardDescription>
        </CardHeader>

        <CardContent className="grid gap-4">
          {error ? (
            <div
              role="alert"
              className="rounded-[var(--radius-md)] border border-[#f6c4c4] bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger-hover)]"
            >
              {error}
            </div>
          ) : null}

          {step === 0 ? (
            <ul className="grid gap-2.5 text-sm text-[var(--text-primary)]">
              <li className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
                <Check
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]"
                  aria-hidden="true"
                />
                <span>Private by default: your records are strictly isolated per workspace.</span>
              </li>
              <li className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
                <Check
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]"
                  aria-hidden="true"
                />
                <span>
                  Real functionality only: no fake data, simulated integrations, or dead controls.
                </span>
              </li>
              <li className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
                <Check
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]"
                  aria-hidden="true"
                />
                <span>
                  Permissioned agency: sensitive or external actions always ask for approval.
                </span>
              </li>
            </ul>
          ) : null}

          {step === 1 ? (
            <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-sm">
              <p className="text-[var(--text-secondary)]">Signed in as</p>
              <p className="mt-0.5 font-medium text-[var(--text-primary)]">{props.initialEmail}</p>
              <div className="mt-3 flex items-center gap-2">
                <Lock className="h-4 w-4 text-[var(--success)]" aria-hidden="true" />
                <span className="text-xs text-[var(--text-secondary)]">
                  Personal workspace provisioned (role: Owner)
                </span>
              </div>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="ob-name">Display name</Label>
                <Input
                  id="ob-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="How should NEXUS address you?"
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="ob-locale">Locale</Label>
                <Select value={locale} onValueChange={setLocale}>
                  <SelectTrigger id="ob-locale">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="en-US">English (US)</SelectItem>
                    <SelectItem value="en-GB">English (UK)</SelectItem>
                    <SelectItem value="en-IN">English (India)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="ob-tz">Timezone (IANA)</Label>
                <Select value={timezone} onValueChange={setTimezone}>
                  <SelectTrigger id="ob-tz">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {timezoneOptions.map((tz) => (
                      <SelectItem key={tz} value={tz}>
                        {tz}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="ob-date">Date format</Label>
                <Select
                  value={dateFormat}
                  onValueChange={(value) => setDateFormat(value as (typeof DATE_FORMATS)[number])}
                >
                  <SelectTrigger id="ob-date">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DATE_FORMATS.map((fmt) => (
                      <SelectItem key={fmt} value={fmt}>
                        {fmt}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="ob-time">Time format</Label>
                <Select
                  value={timeFormat}
                  onValueChange={(value) => setTimeFormat(value as "HOUR_12" | "HOUR_24")}
                >
                  <SelectTrigger id="ob-time">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="HOUR_24">24-hour (14:30)</SelectItem>
                    <SelectItem value="HOUR_12">12-hour (2:30 PM)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="ob-week">Week starts on</Label>
                <Select
                  value={weekStart}
                  onValueChange={(value) => setWeekStart(value as "MONDAY" | "SUNDAY" | "SATURDAY")}
                >
                  <SelectTrigger id="ob-week">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MONDAY">Monday</SelectItem>
                    <SelectItem value="SUNDAY">Sunday</SelectItem>
                    <SelectItem value="SATURDAY">Saturday</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {AVAILABLE_MODULES.map((mod) => {
                const active = selectedModules.includes(mod);
                const meta = MODULE_LABELS[mod];
                return (
                  <button
                    key={mod}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleItem(selectedModules, mod, setSelectedModules)}
                    className={`flex items-center justify-between rounded-[var(--radius-md)] border px-3 py-2.5 text-left text-sm transition-colors ${
                      active
                        ? "border-[var(--accent-solid)] bg-[var(--accent-soft)] text-[var(--text-primary)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]"
                    }`}
                  >
                    <span className="font-medium">{meta.title}</span>
                    <Badge variant={active ? "accent" : "neutral"}>{meta.phase}</Badge>
                  </button>
                );
              })}
            </div>
          ) : null}

          {step === 4 ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {INITIAL_WIDGET_IDS.map((widgetId) => {
                const active = initialWidgets.includes(widgetId);
                return (
                  <button
                    key={widgetId}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleItem(initialWidgets, widgetId, setInitialWidgets)}
                    className={`flex items-center justify-between rounded-[var(--radius-md)] border px-3 py-2.5 text-left text-sm transition-colors ${
                      active
                        ? "border-[var(--accent-solid)] bg-[var(--accent-soft)] text-[var(--text-primary)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]"
                    }`}
                  >
                    <span>{WIDGET_LABELS[widgetId]}</span>
                    {active ? (
                      <Check className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}

          {step === 5 ? (
            <div className="grid gap-2.5">
              {[
                "Google Calendar & Gmail",
                "Microsoft Outlook & Graph",
                "Google Drive / Dropbox",
              ].map((name) => (
                <div
                  key={name}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">{name}</p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      OAuth integrations arrive in Phase C3 with explicit scope explanations.
                    </p>
                  </div>
                  <Badge variant="neutral">Not configured</Badge>
                </div>
              ))}
              <p className="text-xs text-[var(--text-secondary)]">
                You can safely skip this step and continue right away.
              </p>
            </div>
          ) : null}

          {step === 6 ? (
            <div className="grid gap-4">
              <ul className="grid gap-2 text-sm text-[var(--text-secondary)]">
                <li>• AI only accesses records inside workspaces you are authorized to view.</li>
                <li>• Long-term memory can be reviewed, edited, disabled, or deleted anytime.</li>
                <li>
                  • Sending messages, deleting files, or external actions require confirmation.
                </li>
                <li>• NEXUS never trains on or silently shares your personal data.</li>
              </ul>
              <label className="flex items-center justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface-subtle)] p-3.5 text-sm font-medium text-[var(--text-primary)]">
                <span>I understand how AI memory and permission approvals work</span>
                <Switch
                  checked={aiMemoryAcknowledged}
                  onCheckedChange={setAiMemoryAcknowledged}
                  aria-label="Acknowledge AI memory and permissions"
                />
              </label>
            </div>
          ) : null}

          {step === 7 ? (
            <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-sm">
              <Badge variant={props.aiConfigured ? "ai" : "neutral"}>
                {props.aiConfigured ? "AI provider key detected" : "AI not configured"}
              </Badge>
              <p className="mt-3 text-[var(--text-primary)]">
                Conversational AI, authorized retrieval, and memory controls land in{" "}
                <strong>Phase B4</strong>.
              </p>
              <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                No simulated assistant responses are shown before the real provider adapter is
                wired. All productivity, schedule, finance, and knowledge modules will work even
                without AI keys.
              </p>
            </div>
          ) : null}

          {step === 8 ? (
            <div className="grid gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-[var(--text-secondary)]">Display name</span>
                <span className="font-medium text-[var(--text-primary)]">{displayName}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[var(--text-secondary)]">Locale & timezone</span>
                <span className="font-medium text-[var(--text-primary)]">
                  {locale} · {timezone}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[var(--text-secondary)]">Date / time</span>
                <span className="font-medium text-[var(--text-primary)]">
                  {dateFormat} · {timeFormat === "HOUR_24" ? "24-hour" : "12-hour"}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[var(--text-secondary)]">Modules selected</span>
                <span className="font-medium text-[var(--text-primary)] tabular-nums">
                  {selectedModules.length}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[var(--text-secondary)]">Dashboard widgets</span>
                <span className="font-medium text-[var(--text-primary)] tabular-nums">
                  {initialWidgets.length}
                </span>
              </div>
            </div>
          ) : null}
        </CardContent>

        <CardFooter className="justify-between">
          <Button
            type="button"
            variant="secondary"
            disabled={step === 0 || isSaving}
            onClick={() => {
              setError(null);
              setStep((prev) => Math.max(0, prev - 1));
            }}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Back
          </Button>

          {step < STEP_TITLES.length - 1 ? (
            <Button type="button" onClick={handleNext}>
              {step === 5 ? "Skip for now" : "Continue"}
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          ) : (
            <Button type="button" isLoading={isSaving} onClick={handleFinish}>
              Complete setup
            </Button>
          )}
        </CardFooter>
      </Card>
    </div>
  );
}
