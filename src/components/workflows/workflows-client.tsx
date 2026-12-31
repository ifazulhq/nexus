"use client";

import * as React from "react";
import {
  ArrowDown,
  ArrowUp,
  Ban,
  Play,
  Plus,
  RefreshCw,
  Server,
  ShieldAlert,
  Trash2,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { CRON_PRESETS } from "@/domains/workflows/cron";

type StepType =
  | "CONDITION"
  | "CREATE_TASK"
  | "CREATE_NOTE"
  | "CREATE_REMINDER"
  | "SEND_NOTIFICATION"
  | "DISPATCH_REMINDERS"
  | "SUMMARIZE_WORKSPACE"
  | "APPROVAL_GATE";

type FailurePolicy = "STOP" | "CONTINUE" | "RETRY";

export interface WorkflowDto {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  enabled: boolean;
  version: number;
  runCount: number;
  nextRunAt: string | null;
  lastRunAt: string | null;
  triggers: Array<{
    id: string;
    triggerType: "MANUAL" | "SCHEDULED";
    cronExpression: string | null;
    timezone: string;
  }>;
  steps: Array<{
    id: string;
    sequence: number;
    name: string;
    stepType: StepType;
    config: unknown;
    failurePolicy: FailurePolicy;
    maxRetries: number;
    requiresApproval: boolean;
  }>;
}

export interface WorkflowRunDto {
  id: string;
  workflowId: string;
  workflowName: string;
  version: number;
  triggerType: "MANUAL" | "SCHEDULED";
  status: "QUEUED" | "RUNNING" | "AWAITING_APPROVAL" | "SUCCEEDED" | "FAILED" | "CANCELLED";
  idempotencyKey: string;
  attempt: number;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
  stepRuns: Array<{
    id: string;
    sequence: number;
    name: string;
    stepType: StepType;
    status: string;
    attempt: number;
    inputSummary: unknown;
    outputSummary: unknown;
    errorCode: string | null;
    errorMessage: string | null;
    approval: {
      id: string;
      decision: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";
      actionHash: string;
      summary: string;
      riskExplanation: string;
      expiresAt: string;
    } | null;
  }>;
}

export interface WorkerStatusDto {
  redis: { status: "healthy" | "unconfigured" | "unreachable"; latencyMs?: number };
  worker: { online: boolean; lastSeenAt: string | null; workerId: string | null };
  counts: {
    queued: number;
    running: number;
    completed: number;
    failed: number;
    deadLetter: number;
    redisUnavailable: number;
  };
}

export interface BackgroundJobDto {
  id: string;
  queueName: string;
  jobName: string;
  status: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  payloadSummary: unknown;
  resultSummary: unknown;
  createdAt: string;
  completedAt: string | null;
}

interface DraftStep {
  uid: string;
  name: string;
  stepType: StepType;
  failurePolicy: FailurePolicy;
  requiresApproval: boolean;
  titleValue: string;
  operatorValue: "always" | "has_overdue_tasks" | "open_tasks_gt";
}

function runTone(status: WorkflowRunDto["status"]): StatusTone {
  switch (status) {
    case "SUCCEEDED":
      return "healthy";
    case "FAILED":
      return "error";
    case "QUEUED":
    case "RUNNING":
    case "AWAITING_APPROVAL":
      return "warning";
    case "CANCELLED":
    default:
      return "neutral";
  }
}

export function WorkflowsClient({
  workspaceId,
  initialWorkflows,
  initialRuns,
  initialWorkerStatus,
  initialJobs,
}: {
  workspaceId: string;
  initialWorkflows: WorkflowDto[];
  initialRuns: WorkflowRunDto[];
  initialWorkerStatus: WorkerStatusDto;
  initialJobs: BackgroundJobDto[];
}) {
  const [workflows, setWorkflows] = React.useState(initialWorkflows);
  const [runs, setRuns] = React.useState(initialRuns);
  const [workerStatus, setWorkerStatus] = React.useState(initialWorkerStatus);
  const [jobs, setJobs] = React.useState(initialJobs);
  const [activeTab, setActiveTab] = React.useState("workflows");
  const [selectedRunId, setSelectedRunId] = React.useState<string | null>(
    initialRuns[0]?.id ?? null,
  );
  const [deleteTarget, setDeleteTarget] = React.useState<WorkflowDto | null>(null);
  const [isBusy, setIsBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);

  // Builder state
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [triggerType, setTriggerType] = React.useState<"MANUAL" | "SCHEDULED">("MANUAL");
  const [cronExpression, setCronExpression] = React.useState("0 9 * * *");
  const [draftSteps, setDraftSteps] = React.useState<DraftStep[]>([
    {
      uid: "s-1",
      name: "Summarize open work",
      stepType: "SUMMARIZE_WORKSPACE",
      failurePolicy: "RETRY",
      requiresApproval: false,
      titleValue: "",
      operatorValue: "always",
    },
  ]);

  const activeRun = React.useMemo(
    () => runs.find((r) => r.id === selectedRunId) ?? runs[0] ?? null,
    [runs, selectedRunId],
  );

  async function refreshAll() {
    const [wfRes, wsRes] = await Promise.all([
      fetch(`/api/workflows?workspaceId=${encodeURIComponent(workspaceId)}`),
      fetch(`/api/workers/status?workspaceId=${encodeURIComponent(workspaceId)}`),
    ]);
    if (wfRes.ok) {
      const json = await wfRes.json();
      const nextWorkflows = (json.data?.items ?? []) as WorkflowDto[];
      setWorkflows(nextWorkflows);
      const runResults = await Promise.all(
        nextWorkflows.slice(0, 10).map(async (wf) => {
          const r = await fetch(
            `/api/workflows/${wf.id}/runs?workspaceId=${encodeURIComponent(workspaceId)}`,
          );
          if (!r.ok) return [] as WorkflowRunDto[];
          const rj = await r.json();
          return (rj.data?.items ?? []) as WorkflowRunDto[];
        }),
      );
      const merged = runResults
        .flat()
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      setRuns(merged);
    }
    if (wsRes.ok) {
      const json = await wsRes.json();
      setWorkerStatus(json.data.status as WorkerStatusDto);
      setJobs(json.data.jobs as BackgroundJobDto[]);
    }
  }

  function addDraftStep() {
    if (draftSteps.length >= 8) return;
    setDraftSteps((prev) => [
      ...prev,
      {
        uid: `s-${Date.now()}`,
        name: "Create follow-up task",
        stepType: "CREATE_TASK",
        failurePolicy: "STOP",
        requiresApproval: false,
        titleValue: "Review automated summary",
        operatorValue: "always",
      },
    ]);
  }

  function moveStep(index: number, delta: -1 | 1) {
    setDraftSteps((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const item = copy[index]!;
      copy[index] = copy[target]!;
      copy[target] = item;
      return copy;
    });
  }

  async function handleCreateWorkflow(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || isBusy) return;
    setError(null);
    setStatusMsg(null);
    setIsBusy(true);
    try {
      const payload = {
        workspaceId,
        name: name.trim(),
        description: description.trim() || null,
        enabled: true,
        triggers: [
          triggerType === "SCHEDULED"
            ? { triggerType: "SCHEDULED", cronExpression: cronExpression.trim(), timezone: "UTC" }
            : { triggerType: "MANUAL", timezone: "UTC" },
        ],
        steps: draftSteps.map((s) => ({
          name: s.name.trim() || s.stepType,
          stepType: s.stepType,
          failurePolicy: s.failurePolicy,
          maxRetries: s.failurePolicy === "RETRY" ? 2 : 0,
          requiresApproval: s.stepType === "APPROVAL_GATE" ? true : s.requiresApproval,
          config:
            s.stepType === "CONDITION"
              ? { operator: s.operatorValue, threshold: 0 }
              : s.stepType === "CREATE_TASK" ||
                  s.stepType === "CREATE_NOTE" ||
                  s.stepType === "CREATE_REMINDER" ||
                  s.stepType === "SEND_NOTIFICATION"
                ? { title: s.titleValue.trim() || s.name.trim() }
                : {},
        })),
      };

      const res = await fetch("/api/workflows", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Unable to create workflow.");
        return;
      }
      setName("");
      setDescription("");
      setStatusMsg(`Workflow "${json.data.name}" saved (v${json.data.version}).`);
      await refreshAll();
    } finally {
      setIsBusy(false);
    }
  }

  async function handleToggleWorkflow(wf: WorkflowDto, enabled: boolean) {
    setError(null);
    const res = await fetch(`/api/workflows/${wf.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId, enabled }),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setError(json?.error?.message ?? "Failed to update workflow.");
      return;
    }
    setWorkflows((prev) => prev.map((item) => (item.id === wf.id ? { ...item, enabled } : item)));
  }

  async function handleRunWorkflow(wf: WorkflowDto, executeInline: boolean) {
    setError(null);
    setStatusMsg(null);
    setIsBusy(true);
    try {
      const res = await fetch(`/api/workflows/${wf.id}/run`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId, executeInline }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Failed to trigger workflow.");
        return;
      }
      const createdRun = json.data.run as WorkflowRunDto;
      setSelectedRunId(createdRun.id);
      setActiveTab("runs");
      setStatusMsg(
        executeInline
          ? `Workflow "${wf.name}" run finished: ${createdRun.status}.`
          : `Queue status: ${json.data.queueStatus}${json.data.queueNote ? ` — ${json.data.queueNote}` : ""}`,
      );
      await refreshAll();
    } finally {
      setIsBusy(false);
    }
  }

  async function handleDeleteWorkflow() {
    if (!deleteTarget) return;
    const res = await fetch(
      `/api/workflows/${deleteTarget.id}?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: "DELETE" },
    );
    if (res.ok) {
      setDeleteTarget(null);
      setStatusMsg("Workflow deleted.");
      await refreshAll();
    }
  }

  async function handleRunAction(
    runId: string,
    action: "cancel" | "approve" | "reject",
    approval?: NonNullable<WorkflowRunDto["stepRuns"][number]["approval"]>,
  ) {
    setError(null);
    setStatusMsg(null);
    setIsBusy(true);
    try {
      const body =
        action === "approve" && approval
          ? { workspaceId, approvalId: approval.id, actionHash: approval.actionHash, confirm: true }
          : action === "reject" && approval
            ? { workspaceId, approvalId: approval.id, reason: "Rejected by user." }
            : { workspaceId };

      const res = await fetch(`/api/workflow-runs/${runId}/${action}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? `Unable to ${action} run.`);
        return;
      }
      setStatusMsg(`Workflow run updated: ${json.data.status}.`);
      await refreshAll();
    } finally {
      setIsBusy(false);
    }
  }

  async function handleManualQueueJob(
    jobName: "dispatch-due-reminders" | "cleanup-retention" | "ai-workspace-summary",
  ) {
    setError(null);
    setStatusMsg(null);
    setIsBusy(true);
    try {
      const res = await fetch("/api/workers/status", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId, jobName }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Failed to enqueue job.");
        return;
      }
      setStatusMsg(`${jobName}: ${json.data.status} — ${json.data.note}`);
      await refreshAll();
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Actions & Workflows
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Versioned automations, BullMQ background worker jobs, idempotent retries, and run
            inspection.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            tone={
              workerStatus.redis.status === "healthy"
                ? "healthy"
                : workerStatus.redis.status === "unconfigured"
                  ? "neutral"
                  : "warning"
            }
            label={
              workerStatus.redis.status === "healthy"
                ? `Redis (${workerStatus.redis.latencyMs ?? 0} ms)`
                : `Redis ${workerStatus.redis.status}`
            }
          />
          <StatusBadge
            tone={workerStatus.worker.online ? "healthy" : "neutral"}
            label={workerStatus.worker.online ? "Worker online" : "Worker offline"}
          />
          {workerStatus.counts.deadLetter > 0 ? (
            <Badge variant="danger">DLQ: {workerStatus.counts.deadLetter}</Badge>
          ) : null}
          <Button type="button" variant="secondary" size="sm" onClick={refreshAll}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      {!workerStatus.worker.online ? (
        <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
          <Server
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-tertiary)]"
            aria-hidden="true"
          />
          <p>
            Standalone BullMQ worker heartbeat is currently offline. Run{" "}
            <code className="font-mono text-[var(--text-primary)]">pnpm worker</code> in a separate
            terminal to process queued & scheduled jobs automatically. You can still use{" "}
            <strong className="text-[var(--text-primary)]">Run inline</strong> on any workflow to
            execute and inspect it immediately.
          </p>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-[#f6c4c4] bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--danger-hover)]"
        >
          {error}
        </div>
      ) : null}
      {statusMsg ? (
        <div
          role="status"
          className="rounded-[var(--radius-md)] border border-[#b8efe2] bg-[var(--success-soft)] px-4 py-2 text-sm text-[var(--success-text)]"
        >
          {statusMsg}
        </div>
      ) : null}

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="workflows">Workflows ({workflows.length})</TabsTrigger>
          <TabsTrigger value="runs">Run Inspector ({runs.length})</TabsTrigger>
          <TabsTrigger value="jobs">Background Jobs ({jobs.length})</TabsTrigger>
        </TabsList>

        {/* WORKFLOWS BUILDER + LIST */}
        <TabsContent value="workflows" className="grid min-w-0 gap-5">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Zap className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
                Create workflow
              </CardTitle>
              <CardDescription>
                Compose triggers → conditions → actions. Updating triggers or steps automatically
                increments the workflow version.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateWorkflow} className="grid gap-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="wf-name">Workflow name</Label>
                    <Input
                      id="wf-name"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Morning Workspace Digest"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="wf-desc">Description</Label>
                    <Input
                      id="wf-desc"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Optional summary of what this automation does"
                      className="mt-1"
                    />
                  </div>
                </div>

                {/* Trigger block */}
                <div className="grid gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 sm:grid-cols-3">
                  <div>
                    <Label htmlFor="wf-trigger">Trigger</Label>
                    <select
                      id="wf-trigger"
                      value={triggerType}
                      onChange={(e) => setTriggerType(e.target.value as "MANUAL" | "SCHEDULED")}
                      className="mt-1 flex h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
                    >
                      <option value="MANUAL">Manual run</option>
                      <option value="SCHEDULED">Scheduled (Cron UTC)</option>
                    </select>
                  </div>
                  {triggerType === "SCHEDULED" ? (
                    <>
                      <div>
                        <Label htmlFor="wf-cron-preset">Schedule preset</Label>
                        <select
                          id="wf-cron-preset"
                          value={cronExpression}
                          onChange={(e) => setCronExpression(e.target.value)}
                          className="mt-1 flex h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
                        >
                          {CRON_PRESETS.map((p) => (
                            <option key={p.expression} value={p.expression}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <Label htmlFor="wf-cron">Cron expression</Label>
                        <Input
                          id="wf-cron"
                          value={cronExpression}
                          onChange={(e) => setCronExpression(e.target.value)}
                          className="mt-1 font-mono text-sm"
                        />
                      </div>
                    </>
                  ) : null}
                </div>

                {/* Steps visual flow */}
                <div className="grid gap-2.5">
                  <div className="flex items-center justify-between">
                    <Label>Steps (executed in order)</Label>
                    <Button type="button" variant="secondary" size="sm" onClick={addDraftStep}>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add step
                    </Button>
                  </div>

                  {draftSteps.map((step, idx) => (
                    <div
                      key={step.uid}
                      className="grid gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[var(--accent-solid)]">
                          Step #{idx + 1}
                        </span>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Move step ${idx + 1} up`}
                            onClick={() => moveStep(idx, -1)}
                            disabled={idx === 0}
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Move step ${idx + 1} down`}
                            onClick={() => moveStep(idx, 1)}
                            disabled={idx === draftSteps.length - 1}
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          {draftSteps.length > 1 ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Remove step ${idx + 1}`}
                              onClick={() =>
                                setDraftSteps((prev) =>
                                  prev.filter((item) => item.uid !== step.uid),
                                )
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          ) : null}
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-3">
                        <div>
                          <Label htmlFor={`step-name-${step.uid}`} className="text-xs">
                            Step label
                          </Label>
                          <Input
                            id={`step-name-${step.uid}`}
                            required
                            value={step.name}
                            onChange={(e) =>
                              setDraftSteps((prev) =>
                                prev.map((it) =>
                                  it.uid === step.uid ? { ...it, name: e.target.value } : it,
                                ),
                              )
                            }
                            className="mt-1 h-9 text-sm"
                          />
                        </div>
                        <div>
                          <Label htmlFor={`step-type-${step.uid}`} className="text-xs">
                            Action / Condition type
                          </Label>
                          <select
                            id={`step-type-${step.uid}`}
                            value={step.stepType}
                            onChange={(e) =>
                              setDraftSteps((prev) =>
                                prev.map((it) =>
                                  it.uid === step.uid
                                    ? { ...it, stepType: e.target.value as StepType }
                                    : it,
                                ),
                              )
                            }
                            className="mt-1 flex h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm"
                          >
                            <option value="CONDITION">Condition check</option>
                            <option value="CREATE_TASK">Create task</option>
                            <option value="CREATE_NOTE">Create note</option>
                            <option value="CREATE_REMINDER">Create reminder (+60m)</option>
                            <option value="SEND_NOTIFICATION">Send notification</option>
                            <option value="DISPATCH_REMINDERS">Dispatch due reminders</option>
                            <option value="SUMMARIZE_WORKSPACE">Workspace digest</option>
                            <option value="APPROVAL_GATE">Human approval gate</option>
                          </select>
                        </div>
                        <div>
                          <Label htmlFor={`step-policy-${step.uid}`} className="text-xs">
                            Failure policy
                          </Label>
                          <select
                            id={`step-policy-${step.uid}`}
                            value={step.failurePolicy}
                            onChange={(e) =>
                              setDraftSteps((prev) =>
                                prev.map((it) =>
                                  it.uid === step.uid
                                    ? { ...it, failurePolicy: e.target.value as FailurePolicy }
                                    : it,
                                ),
                              )
                            }
                            className="mt-1 flex h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm"
                          >
                            <option value="STOP">Stop workflow</option>
                            <option value="RETRY">Retry (up to 2x)</option>
                            <option value="CONTINUE">Continue to next</option>
                          </select>
                        </div>
                      </div>

                      {step.stepType === "CONDITION" ? (
                        <div className="sm:max-w-xs">
                          <Label htmlFor={`step-op-${step.uid}`} className="text-xs">
                            Condition rule
                          </Label>
                          <select
                            id={`step-op-${step.uid}`}
                            value={step.operatorValue}
                            onChange={(e) =>
                              setDraftSteps((prev) =>
                                prev.map((it) =>
                                  it.uid === step.uid
                                    ? {
                                        ...it,
                                        operatorValue: e.target.value as DraftStep["operatorValue"],
                                      }
                                    : it,
                                ),
                              )
                            }
                            className="mt-1 flex h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm"
                          >
                            <option value="always">Always run</option>
                            <option value="has_overdue_tasks">Only if overdue tasks exist</option>
                            <option value="open_tasks_gt">Only if open tasks &gt; 0</option>
                          </select>
                        </div>
                      ) : step.stepType === "CREATE_TASK" ||
                        step.stepType === "CREATE_NOTE" ||
                        step.stepType === "CREATE_REMINDER" ||
                        step.stepType === "SEND_NOTIFICATION" ? (
                        <div>
                          <Label htmlFor={`step-title-${step.uid}`} className="text-xs">
                            Title / headline
                          </Label>
                          <Input
                            id={`step-title-${step.uid}`}
                            value={step.titleValue}
                            onChange={(e) =>
                              setDraftSteps((prev) =>
                                prev.map((it) =>
                                  it.uid === step.uid ? { ...it, titleValue: e.target.value } : it,
                                ),
                              )
                            }
                            placeholder="Title created when this step executes"
                            className="mt-1 h-9 text-sm"
                          />
                        </div>
                      ) : null}

                      {step.stepType !== "APPROVAL_GATE" ? (
                        <div className="flex items-center gap-2">
                          <Checkbox
                            id={`step-approval-${step.uid}`}
                            checked={step.requiresApproval}
                            onCheckedChange={(checked) =>
                              setDraftSteps((prev) =>
                                prev.map((it) =>
                                  it.uid === step.uid
                                    ? { ...it, requiresApproval: Boolean(checked) }
                                    : it,
                                ),
                              )
                            }
                          />
                          <Label
                            htmlFor={`step-approval-${step.uid}`}
                            className="text-xs font-normal"
                          >
                            Require explicit approval before running this step
                          </Label>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>

                <div className="flex justify-end">
                  <Button type="submit" size="sm" disabled={isBusy || !name.trim()}>
                    Save workflow
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {workflows.length === 0 ? (
            <Card className="p-6 text-sm text-[var(--text-secondary)]">
              No workflows created yet. Build your first automation above.
            </Card>
          ) : (
            <div className="grid gap-3">
              {workflows.map((wf) => (
                <Card key={wf.id} className="min-w-0 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="break-words text-base font-semibold text-[var(--text-primary)]">
                          {wf.name}
                        </h3>
                        <Badge variant="neutral">v{wf.version}</Badge>
                        <StatusBadge
                          tone={wf.enabled ? "healthy" : "neutral"}
                          label={wf.enabled ? "Enabled" : "Paused"}
                        />
                        {wf.triggers[0]?.triggerType === "SCHEDULED" ? (
                          <Badge variant="accent" className="font-mono">
                            {wf.triggers[0].cronExpression}
                          </Badge>
                        ) : (
                          <Badge variant="neutral">Manual</Badge>
                        )}
                      </div>
                      {wf.description ? (
                        <p className="mt-1 text-xs text-[var(--text-secondary)]">
                          {wf.description}
                        </p>
                      ) : null}
                      <p className="mt-2 text-xs text-[var(--text-tertiary)]">
                        {wf.steps.length} step(s): {wf.steps.map((s) => s.name).join(" → ")} ·{" "}
                        {wf.runCount} run(s)
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Switch
                        aria-label={`Toggle workflow ${wf.name}`}
                        checked={wf.enabled}
                        onCheckedChange={(checked) => handleToggleWorkflow(wf, checked)}
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleRunWorkflow(wf, true)}
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        Run inline
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleRunWorkflow(wf, false)}
                      >
                        Queue run
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete workflow ${wf.name}`}
                        onClick={() => setDeleteTarget(wf)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* RUN INSPECTOR */}
        <TabsContent value="runs" className="grid min-w-0 gap-4 lg:grid-cols-[260px_1fr]">
          <Card className="min-w-0 p-3">
            <p className="mb-2 px-1 text-xs font-semibold text-[var(--text-primary)]">
              Workflow runs ({runs.length})
            </p>
            {runs.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-[var(--text-tertiary)]">
                No runs recorded yet.
              </p>
            ) : (
              <ul className="grid max-h-[500px] gap-1.5 overflow-y-auto">
                {runs.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedRunId(r.id)}
                      className={`w-full rounded-[var(--radius-md)] border p-2.5 text-left ${
                        activeRun?.id === r.id
                          ? "border-[var(--accent-solid)] bg-[var(--accent-soft)]"
                          : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)]"
                      }`}
                    >
                      <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                        {r.workflowName} · v{r.version}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <StatusBadge tone={runTone(r.status)} label={r.status} />
                        <span className="font-mono text-[10px] text-[var(--text-tertiary)]">
                          {r.triggerType}
                        </span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="min-w-0 p-4 sm:p-5">
            {!activeRun ? (
              <p className="py-10 text-center text-sm text-[var(--text-secondary)]">
                Trigger a workflow to inspect its step logs and approvals here.
              </p>
            ) : (
              <div className="grid min-w-0 gap-4">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border)] pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone={runTone(activeRun.status)} label={activeRun.status} />
                      <Badge variant="neutral">v{activeRun.version}</Badge>
                      <Badge variant="neutral">{activeRun.triggerType}</Badge>
                    </div>
                    <h3 className="mt-2 text-base font-semibold text-[var(--text-primary)]">
                      {activeRun.workflowName}
                    </h3>
                  </div>
                  {activeRun.status !== "SUCCEEDED" &&
                  activeRun.status !== "FAILED" &&
                  activeRun.status !== "CANCELLED" ? (
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => handleRunAction(activeRun.id, "cancel")}
                    >
                      <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                      Cancel run
                    </Button>
                  ) : null}
                </div>

                {activeRun.stepRuns.map((sr) => (
                  <div
                    key={sr.id}
                    className="min-w-0 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-[var(--text-secondary)]">
                          #{sr.sequence}
                        </span>
                        <span className="font-medium text-[var(--text-primary)]">{sr.name}</span>
                        <Badge variant="neutral">{sr.stepType}</Badge>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] text-[var(--text-tertiary)]">
                          Attempt {sr.attempt}
                        </span>
                        <StatusBadge
                          tone={
                            sr.status === "SUCCEEDED"
                              ? "healthy"
                              : sr.status === "FAILED"
                                ? "error"
                                : sr.status === "AWAITING_APPROVAL"
                                  ? "warning"
                                  : "neutral"
                          }
                          label={sr.status}
                        />
                      </div>
                    </div>

                    {sr.outputSummary ? (
                      <pre className="mt-2 max-w-full overflow-x-auto rounded bg-[var(--surface-subtle)] p-2 font-mono text-[11px] text-[var(--text-secondary)]">
                        {JSON.stringify(sr.outputSummary, null, 2)}
                      </pre>
                    ) : null}

                    {sr.errorMessage ? (
                      <p className="mt-2 text-[var(--danger-hover)]">
                        <strong>{sr.errorCode}:</strong> {sr.errorMessage}
                      </p>
                    ) : null}

                    {sr.approval ? (
                      <div className="mt-3 rounded-[var(--radius-md)] border border-[#f5d59c] bg-[var(--warning-soft)] p-3">
                        <p className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                          <ShieldAlert
                            className="h-3.5 w-3.5 text-[var(--warning)]"
                            aria-hidden="true"
                          />
                          Approval gate · {sr.approval.decision}
                        </p>
                        <p className="mt-1 text-[var(--text-secondary)]">{sr.approval.summary}</p>
                        <p className="mt-1 font-mono text-[10px] text-[var(--text-tertiary)]">
                          Hash: {sr.approval.actionHash.slice(0, 12)}…
                        </p>
                        {sr.approval.decision === "PENDING" ? (
                          <div className="mt-2 flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => handleRunAction(activeRun.id, "approve", sr.approval!)}
                            >
                              Approve step
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => handleRunAction(activeRun.id, "reject", sr.approval!)}
                            >
                              Reject
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </TabsContent>

        {/* BACKGROUND JOBS */}
        <TabsContent value="jobs" className="grid min-w-0 gap-4">
          <Card className="min-w-0">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Queue summary & manual dispatch</CardTitle>
              <CardDescription>
                Live BullMQ / Redis counts recorded per idempotency key.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-2 sm:grid-cols-5">
                {[
                  { label: "Queued", value: workerStatus.counts.queued },
                  { label: "Running", value: workerStatus.counts.running },
                  { label: "Completed", value: workerStatus.counts.completed },
                  { label: "Dead-letter", value: workerStatus.counts.deadLetter },
                  { label: "Redis unavailable", value: workerStatus.counts.redisUnavailable },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3"
                  >
                    <p className="text-[11px] text-[var(--text-secondary)]">{stat.label}</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums">{stat.value}</p>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => handleManualQueueJob("dispatch-due-reminders")}
                >
                  Enqueue reminder dispatch
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => handleManualQueueJob("cleanup-retention")}
                >
                  Enqueue retention cleanup
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => handleManualQueueJob("ai-workspace-summary")}
                >
                  Enqueue workspace digest
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="min-w-0 max-w-full overflow-x-auto p-4">
            {jobs.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">
                No background job records yet. Start <code className="font-mono">pnpm worker</code>{" "}
                or enqueue a job above.
              </p>
            ) : (
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="border-b border-[var(--border)] text-[var(--text-tertiary)]">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Queue</th>
                    <th className="py-2 pr-3 font-medium">Job</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Attempts</th>
                    <th className="py-2 pr-3 font-medium">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {jobs.map((j) => (
                    <tr key={j.id}>
                      <td className="py-2 pr-3 font-mono">{j.queueName}</td>
                      <td className="py-2 pr-3 font-medium">{j.jobName}</td>
                      <td className="py-2 pr-3">
                        <Badge
                          variant={
                            j.status === "COMPLETED"
                              ? "success"
                              : j.status === "DEAD_LETTER" || j.status === "FAILED"
                                ? "danger"
                                : j.status === "REDIS_UNAVAILABLE"
                                  ? "warning"
                                  : "neutral"
                          }
                        >
                          {j.status}
                        </Badge>
                      </td>
                      <td className="py-2 pr-3 tabular-nums">
                        {j.attempts} / {j.maxAttempts}
                      </td>
                      <td className="max-w-[260px] truncate py-2 pr-3 text-[var(--text-secondary)]">
                        {j.lastError ?? "OK"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete workflow?"
        description="This permanently removes the workflow definition and its run history."
        confirmLabel="Delete workflow"
        destructive
        onConfirm={handleDeleteWorkflow}
      />
    </div>
  );
}
