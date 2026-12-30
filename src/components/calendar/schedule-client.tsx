"use client";

import * as React from "react";
import {
  AlertTriangle,
  Bell,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/state-views";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { ExpandedCalendarOccurrence } from "@/domains/calendar/logic";

export interface ReminderItem {
  id: string;
  eventId: string | null;
  title: string;
  body: string | null;
  dueAt: string;
  timezone: string;
  recurrenceRule: string | null;
  status: "PENDING" | "SENT" | "SNOOZED" | "DISMISSED";
}

type CalendarView = "day" | "week" | "month" | "agenda";

function toDateInput(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function toDateTimeLocalValue(iso: string): string {
  return iso.slice(0, 16);
}

function formatDisplayTime(iso: string, timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace("T", " ");
  }
}

function computeRange(anchor: Date, view: CalendarView): { from: Date; to: Date; label: string } {
  const start = new Date(
    Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), anchor.getUTCDate()),
  );
  if (view === "day") {
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    return { from: start, to: end, label: toDateInput(start) };
  }
  if (view === "week") {
    const dow = (start.getUTCDay() + 6) % 7; // Monday start
    start.setUTCDate(start.getUTCDate() - dow);
    const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
    return {
      from: start,
      to: end,
      label: `${toDateInput(start)} – ${toDateInput(new Date(end.getTime() - 1))}`,
    };
  }
  if (view === "month") {
    const first = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1));
    const end = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 1));
    const label = first.toLocaleString("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
    return { from: first, to: end, label };
  }
  // agenda: next 30 days
  const end = new Date(start.getTime() + 30 * 24 * 60 * 60 * 1000);
  return { from: start, to: end, label: "Next 30 days" };
}

export function ScheduleClient({
  workspaceId,
  timezone,
  initialOccurrences,
  initialReminders,
  initialFromIso,
}: {
  workspaceId: string;
  timezone: string;
  initialOccurrences: ExpandedCalendarOccurrence[];
  initialReminders: ReminderItem[];
  initialFromIso: string;
}) {
  const [view, setView] = React.useState<CalendarView>("week");
  const [anchor, setAnchor] = React.useState<Date>(() => new Date(initialFromIso));
  const [occurrences, setOccurrences] =
    React.useState<ExpandedCalendarOccurrence[]>(initialOccurrences);
  const [reminders, setReminders] = React.useState<ReminderItem[]>(initialReminders);
  const [isLoading, setIsLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  // Event dialog state
  const [eventDialogOpen, setEventDialogOpen] = React.useState(false);
  const [editingEventId, setEditingEventId] = React.useState<string | null>(null);
  const [evTitle, setEvTitle] = React.useState("");
  const [evDesc, setEvDesc] = React.useState("");
  const [evLocation, setEvLocation] = React.useState("");
  const [evStart, setEvStart] = React.useState("");
  const [evEnd, setEvEnd] = React.useState("");
  const [evAllDay, setEvAllDay] = React.useState(false);
  const [evRecurrence, setEvRecurrence] = React.useState("NONE");
  const [evReminder, setEvReminder] = React.useState("15");
  const [isSaving, setIsSaving] = React.useState(false);
  const [deleteEventId, setDeleteEventId] = React.useState<string | null>(null);

  // Reminder dialog state
  const [remDialogOpen, setRemDialogOpen] = React.useState(false);
  const [remTitle, setRemTitle] = React.useState("");
  const [remBody, setRemBody] = React.useState("");
  const [remDue, setRemDue] = React.useState("");
  const [remRecurrence, setRemRecurrence] = React.useState("NONE");

  const range = React.useMemo(() => computeRange(anchor, view), [anchor, view]);
  const conflictCount = occurrences.filter((o) => o.conflictIds.length > 0).length;

  const reloadCalendar = React.useCallback(
    async (targetAnchor: Date = anchor, targetView: CalendarView = view) => {
      setIsLoading(true);
      setError(null);
      try {
        const r = computeRange(targetAnchor, targetView);
        const params = new URLSearchParams({
          workspaceId,
          from: r.from.toISOString(),
          to: r.to.toISOString(),
          timezone,
        });
        const response = await fetch(`/api/calendar?${params.toString()}`);
        const json = await response.json();
        if (!response.ok) {
          setError(json?.error?.message ?? "Unable to load schedule.");
          return;
        }
        setOccurrences(json.data.occurrences as ExpandedCalendarOccurrence[]);
      } catch {
        setError("Network error while loading calendar.");
      } finally {
        setIsLoading(false);
      }
    },
    [anchor, timezone, view, workspaceId],
  );

  const reloadReminders = React.useCallback(async () => {
    const response = await fetch(`/api/reminders?workspaceId=${encodeURIComponent(workspaceId)}`);
    const json = await response.json();
    if (response.ok) {
      setReminders(json.data as ReminderItem[]);
    }
  }, [workspaceId]);

  function shiftRange(direction: -1 | 1) {
    const next = new Date(anchor.getTime());
    if (view === "day") next.setUTCDate(next.getUTCDate() + direction);
    else if (view === "week") next.setUTCDate(next.getUTCDate() + direction * 7);
    else if (view === "month") next.setUTCMonth(next.getUTCMonth() + direction);
    else next.setUTCDate(next.getUTCDate() + direction * 30);
    setAnchor(next);
    void reloadCalendar(next, view);
  }

  function openCreateEvent() {
    const now = new Date();
    const later = new Date(now.getTime() + 60 * 60 * 1000);
    setEditingEventId(null);
    setEvTitle("");
    setEvDesc("");
    setEvLocation("");
    setEvStart(toDateTimeLocalValue(now.toISOString()));
    setEvEnd(toDateTimeLocalValue(later.toISOString()));
    setEvAllDay(false);
    setEvRecurrence("NONE");
    setEvReminder("15");
    setError(null);
    setEventDialogOpen(true);
  }

  function openEditEvent(occ: ExpandedCalendarOccurrence) {
    setEditingEventId(occ.eventId);
    setEvTitle(occ.title);
    setEvDesc(occ.description ?? "");
    setEvLocation(occ.location ?? "");
    setEvStart(toDateTimeLocalValue(occ.startAt));
    setEvEnd(toDateTimeLocalValue(occ.endAt));
    setEvAllDay(occ.isAllDay);
    setEvRecurrence(occ.recurrenceRule ?? "NONE");
    setEvReminder("NONE");
    setError(null);
    setEventDialogOpen(true);
  }

  async function handleSaveEvent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const startIso = new Date(`${evStart}:00.000Z`).toISOString();
    const endIso = new Date(`${evEnd}:00.000Z`).toISOString();
    if (Date.parse(endIso) <= Date.parse(startIso)) {
      setError("End time must be after start time.");
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        ...(editingEventId ? {} : { workspaceId }),
        title: evTitle.trim(),
        description: evDesc.trim() || null,
        location: evLocation.trim() || null,
        startAt: startIso,
        endAt: endIso,
        timezone,
        isAllDay: evAllDay,
        recurrenceRule: evRecurrence === "NONE" ? null : evRecurrence,
        ...(!editingEventId && evReminder !== "NONE"
          ? { reminderMinutesBefore: Number.parseInt(evReminder, 10) }
          : {}),
      };
      const url = editingEventId
        ? `/api/events/${editingEventId}?workspaceId=${encodeURIComponent(workspaceId)}`
        : "/api/events";
      const response = await fetch(url, {
        method: editingEventId ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await response.json();
      if (!response.ok) {
        setError(json?.error?.message ?? "Unable to save event.");
        return;
      }
      setEventDialogOpen(false);
      setFeedback(editingEventId ? "Event updated." : "Event created.");
      await Promise.all([reloadCalendar(), reloadReminders()]);
    } catch {
      setError("Network error while saving event.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleConfirmDeleteEvent() {
    if (!deleteEventId) return;
    const response = await fetch(
      `/api/events/${deleteEventId}?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: "DELETE" },
    );
    if (!response.ok) {
      setError("Unable to delete event.");
      return;
    }
    setDeleteEventId(null);
    setEventDialogOpen(false);
    setFeedback("Event deleted.");
    await reloadCalendar();
  }

  async function handleCreateReminder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!remTitle.trim() || !remDue) return;
    setError(null);
    const response = await fetch("/api/reminders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        workspaceId,
        title: remTitle.trim(),
        body: remBody.trim() || null,
        dueAt: new Date(`${remDue}:00.000Z`).toISOString(),
        timezone,
        recurrenceRule: remRecurrence === "NONE" ? null : remRecurrence,
        channels: ["in_app"],
      }),
    });
    const json = await response.json();
    if (!response.ok) {
      setError(json?.error?.message ?? "Unable to create reminder.");
      return;
    }
    setRemDialogOpen(false);
    setRemTitle("");
    setRemBody("");
    setFeedback("Reminder created.");
    await reloadReminders();
  }

  async function handleSnooze(reminderId: string, minutes: number) {
    const response = await fetch(
      `/api/reminders/${reminderId}/snooze?workspaceId=${encodeURIComponent(workspaceId)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ minutes }),
      },
    );
    if (!response.ok) {
      setError("Unable to snooze reminder.");
      return;
    }
    setFeedback(`Snoozed for ${minutes} minutes.`);
    await reloadReminders();
  }

  async function handleDismiss(reminderId: string) {
    const response = await fetch(
      `/api/reminders/${reminderId}/dismiss?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: "POST" },
    );
    if (!response.ok) {
      setError("Unable to dismiss reminder.");
      return;
    }
    await reloadReminders();
  }

  async function handleDeleteReminder(reminderId: string) {
    const response = await fetch(
      `/api/reminders/${reminderId}?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: "DELETE" },
    );
    if (!response.ok) {
      setError("Unable to delete reminder.");
      return;
    }
    await reloadReminders();
  }

  async function handleDispatchDue() {
    const response = await fetch(
      `/api/reminders/dispatch?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: "POST" },
    );
    const json = await response.json();
    if (!response.ok) {
      setError(json?.error?.message ?? "Unable to check due reminders.");
      return;
    }
    setFeedback(
      `Checked due reminders: ${json.data.dispatched} delivered, ${json.data.skippedQuietHours} held for quiet hours.`,
    );
    await reloadReminders();
  }

  const monthDays = React.useMemo(() => {
    if (view !== "month") return [];
    const first = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1));
    const total = new Date(
      Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0),
    ).getUTCDate();
    return Array.from({ length: total }, (_, idx) => {
      const d = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), idx + 1));
      const key = toDateInput(d);
      return {
        day: idx + 1,
        key,
        events: occurrences.filter((o) => o.startAt.slice(0, 10) === key),
      };
    });
  }, [anchor, occurrences, view]);

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Schedule & reminders
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            UTC-stored, timezone-aware events ({timezone}) with DST-safe recurrence and conflict
            detection.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="neutral">External sync: Not configured</Badge>
          {conflictCount > 0 ? (
            <Badge variant="warning">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              {conflictCount} {conflictCount === 1 ? "conflict" : "conflicts"}
            </Badge>
          ) : null}
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-[#f6c4c4] bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger-hover)]"
        >
          {error}
        </div>
      ) : null}
      {feedback ? (
        <div
          role="status"
          className="rounded-[var(--radius-md)] border border-[#b8efe2] bg-[var(--success-soft)] px-4 py-2 text-sm text-[var(--success-text)]"
        >
          {feedback}
        </div>
      ) : null}

      <Tabs defaultValue="calendar">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="calendar">Calendar</TabsTrigger>
            <TabsTrigger value="reminders">
              Reminders (
              {reminders.filter((r) => r.status === "PENDING" || r.status === "SNOOZED").length})
            </TabsTrigger>
          </TabsList>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                const now = new Date();
                setRemTitle("");
                setRemBody("");
                setRemDue(
                  toDateTimeLocalValue(new Date(now.getTime() + 30 * 60_000).toISOString()),
                );
                setRemRecurrence("NONE");
                setRemDialogOpen(true);
              }}
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              New reminder
            </Button>
            <Button type="button" size="sm" onClick={openCreateEvent}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New event
            </Button>
          </div>
        </div>

        <TabsContent value="calendar" className="grid gap-4">
          <Card className="p-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="icon-sm"
                  aria-label="Previous period"
                  onClick={() => shiftRange(-1)}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const today = new Date();
                    setAnchor(today);
                    void reloadCalendar(today, view);
                  }}
                >
                  Today
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon-sm"
                  aria-label="Next period"
                  onClick={() => shiftRange(1)}
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
                <span className="ml-2 text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                  {range.label}
                </span>
              </div>

              <div className="flex flex-wrap gap-1">
                {(["day", "week", "month", "agenda"] as const).map((v) => (
                  <Button
                    key={v}
                    type="button"
                    size="sm"
                    variant={view === v ? "primary" : "ghost"}
                    onClick={() => {
                      setView(v);
                      void reloadCalendar(anchor, v);
                    }}
                  >
                    {v.charAt(0).toUpperCase() + v.slice(1)}
                  </Button>
                ))}
              </div>
            </div>
          </Card>

          {isLoading ? (
            <p className="text-sm text-[var(--text-secondary)]">Loading schedule…</p>
          ) : view === "month" ? (
            <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7">
              {monthDays.map((cell) => (
                <Card key={cell.key} className="min-h-[100px] p-2.5">
                  <p className="text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
                    {cell.day}
                  </p>
                  <div className="mt-1.5 grid gap-1">
                    {cell.events.map((occ) => (
                      <button
                        key={occ.occurrenceKey}
                        type="button"
                        onClick={() => openEditEvent(occ)}
                        className={`truncate rounded px-1.5 py-1 text-left text-[11px] font-medium ${
                          occ.conflictIds.length > 0
                            ? "bg-[var(--warning-soft)] text-[var(--warning-text)]"
                            : "bg-[var(--accent-soft)] text-[var(--accent-hover)]"
                        }`}
                      >
                        {occ.title}
                      </button>
                    ))}
                  </div>
                </Card>
              ))}
            </div>
          ) : occurrences.length === 0 ? (
            <EmptyState
              title="No events in this period"
              description="Create an event or convert a task from /tasks into a focus time block."
              actionLabel="Create event"
              onAction={openCreateEvent}
            />
          ) : (
            <div className="grid gap-3">
              {occurrences.map((occ) => (
                <Card key={occ.occurrenceKey} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <button
                        type="button"
                        onClick={() => openEditEvent(occ)}
                        className="text-left text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--accent-solid)]"
                      >
                        {occ.title}
                      </button>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--text-secondary)] tabular-nums">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {occ.isAllDay
                          ? `${occ.startAt.slice(0, 10)} (All day)`
                          : `${formatDisplayTime(occ.startAt, timezone)} → ${formatDisplayTime(occ.endAt, timezone)}`}
                        {occ.location ? ` · ${occ.location}` : ""}
                      </p>
                      {occ.description ? (
                        <p className="mt-1 text-xs text-[var(--text-secondary)]">
                          {occ.description}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {occ.conflictIds.length > 0 ? (
                        <Badge variant="warning">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          Conflict
                        </Badge>
                      ) : null}
                      {occ.recurrenceRule ? <Badge variant="ai">{occ.recurrenceRule}</Badge> : null}
                      {occ.taskId ? <Badge variant="accent">Task block</Badge> : null}
                      <Badge variant="neutral">{occ.status}</Badge>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="reminders" className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-[var(--text-secondary)]">
              In-app dispatch respects your quiet hours and uses idempotency keys to avoid
              duplicates. Automated background dispatch joins in Phase C2.
            </p>
            <Button type="button" variant="secondary" size="sm" onClick={handleDispatchDue}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Check due reminders
            </Button>
          </div>

          {reminders.length === 0 ? (
            <EmptyState
              title="No reminders yet"
              description="Add a reminder here or attach one when creating a calendar event."
            />
          ) : (
            <div className="grid gap-3">
              {reminders.map((rem) => (
                <Card key={rem.id}>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <CardTitle className="text-sm">{rem.title}</CardTitle>
                        <CardDescription className="mt-0.5 text-xs tabular-nums">
                          Due {formatDisplayTime(rem.dueAt, timezone)} ({timezone})
                          {rem.body ? ` · ${rem.body}` : ""}
                        </CardDescription>
                      </div>
                      <Badge
                        variant={
                          rem.status === "SENT"
                            ? "success"
                            : rem.status === "SNOOZED"
                              ? "warning"
                              : "neutral"
                        }
                      >
                        {rem.status}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-wrap items-center gap-2">
                    {rem.status === "PENDING" || rem.status === "SNOOZED" ? (
                      <>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => handleSnooze(rem.id, 15)}
                        >
                          Snooze 15m
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => handleSnooze(rem.id, 60)}
                        >
                          Snooze 1h
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDismiss(rem.id)}
                        >
                          Dismiss
                        </Button>
                      </>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Delete reminder ${rem.title}`}
                      onClick={() => handleDeleteReminder(rem.id)}
                    >
                      <Trash2 className="h-4 w-4 text-[var(--danger)]" aria-hidden="true" />
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Create/Edit Event Dialog */}
      <Dialog open={eventDialogOpen} onOpenChange={setEventDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingEventId ? "Edit event" : "Create event"}</DialogTitle>
            <DialogDescription>
              Timestamps are stored in UTC with timezone {timezone}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEvent} className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="ev-title">Title</Label>
              <Input
                id="ev-title"
                required
                value={evTitle}
                onChange={(e) => setEvTitle(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ev-desc">Description</Label>
              <Textarea id="ev-desc" value={evDesc} onChange={(e) => setEvDesc(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ev-loc">Location</Label>
              <Input
                id="ev-loc"
                value={evLocation}
                onChange={(e) => setEvLocation(e.target.value)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="ev-start">Start (UTC)</Label>
                <Input
                  id="ev-start"
                  type="datetime-local"
                  required
                  value={evStart}
                  onChange={(e) => setEvStart(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ev-end">End (UTC)</Label>
                <Input
                  id="ev-end"
                  type="datetime-local"
                  required
                  value={evEnd}
                  onChange={(e) => setEvEnd(e.target.value)}
                />
              </div>
            </div>
            <label className="flex items-center justify-between text-sm">
              <span>All-day event</span>
              <Switch checked={evAllDay} onCheckedChange={setEvAllDay} />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="ev-recur">Recurrence</Label>
                <Select value={evRecurrence} onValueChange={setEvRecurrence}>
                  <SelectTrigger id="ev-recur">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">None</SelectItem>
                    <SelectItem value="DAILY">Daily</SelectItem>
                    <SelectItem value="WEEKLY">Weekly</SelectItem>
                    <SelectItem value="MONTHLY">Monthly</SelectItem>
                    <SelectItem value="YEARLY">Yearly</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {!editingEventId ? (
                <div className="grid gap-1.5">
                  <Label htmlFor="ev-rem">Reminder</Label>
                  <Select value={evReminder} onValueChange={setEvReminder}>
                    <SelectTrigger id="ev-rem">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NONE">No reminder</SelectItem>
                      <SelectItem value="0">At start time</SelectItem>
                      <SelectItem value="15">15 minutes before</SelectItem>
                      <SelectItem value="60">1 hour before</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>
            <DialogFooter className="justify-between">
              {editingEventId ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => setDeleteEventId(editingEventId)}
                >
                  Delete
                </Button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <Button type="button" variant="secondary" onClick={() => setEventDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={isSaving}>
                  {editingEventId ? "Save event" : "Create event"}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* New Reminder Dialog */}
      <Dialog open={remDialogOpen} onOpenChange={setRemDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Create reminder</DialogTitle>
            <DialogDescription>
              Delivers in-app using your quiet hours preferences.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateReminder} className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="rem-title">Title</Label>
              <Input
                id="rem-title"
                required
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="rem-body">Details (optional)</Label>
              <Textarea
                id="rem-body"
                value={remBody}
                onChange={(e) => setRemBody(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="rem-due">Due at (UTC)</Label>
              <Input
                id="rem-due"
                type="datetime-local"
                required
                value={remDue}
                onChange={(e) => setRemDue(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="rem-recur">Recurrence</Label>
              <Select value={remRecurrence} onValueChange={setRemRecurrence}>
                <SelectTrigger id="rem-recur">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">One-time</SelectItem>
                  <SelectItem value="DAILY">Daily</SelectItem>
                  <SelectItem value="WEEKLY">Weekly</SelectItem>
                  <SelectItem value="MONTHLY">Monthly</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setRemDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Create reminder</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteEventId)}
        onOpenChange={(open) => !open && setDeleteEventId(null)}
        title="Delete event?"
        description="This permanently removes the calendar event."
        confirmLabel="Delete event"
        destructive
        onConfirm={handleConfirmDeleteEvent}
      />
    </div>
  );
}
