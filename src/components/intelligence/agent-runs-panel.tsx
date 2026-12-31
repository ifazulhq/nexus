"use client";

import * as React from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ClipboardList,
  Pause,
  Play,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import type { AgentPlan } from "@/domains/agent-execution/schemas";

export interface AgentApprovalDto {
  id: string;
  decision: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";
  actionHash: string;
  summary: string;
  destination: string;
  affectedData: string;
  estimatedCost: string | null;
  riskLevel: "LOW" | "MODERATE" | "HIGH" | "CRITICAL_EXTERNAL";
  riskExplanation: string;
  decidedAt: string | null;
  expiresAt: string;
}

export interface AgentStepDto {
  id: string;
  sequence: number;
  toolName: string;
  title: string;
  riskLevel: "LOW" | "MODERATE" | "HIGH" | "CRITICAL_EXTERNAL";
  status: string;
  approvalRequired: boolean;
  actionHash: string;
  inputSummary: unknown;
  outputSummary: unknown;
  verificationStatus: string | null;
  verificationNote: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  approval: AgentApprovalDto | null;
}

export interface AgentRunDto {
  id: string;
  workspaceId: string;
  conversationId: string | null;
  requestText: string;
  status:
    "PLANNING" | "AWAITING_APPROVAL" | "RUNNING" | "PAUSED" | "SUCCEEDED" | "FAILED" | "CANCELLED";
  riskLevel: "LOW" | "MODERATE" | "HIGH" | "CRITICAL_EXTERNAL";
  plan: AgentPlan;
  maxSteps: number;
  maxDurationMs: number;
  stepsExecuted: number;
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  steps: AgentStepDto[];
}

export interface ToolCatalogItemDto {
  name: string;
  category: "read" | "low_risk_write" | "sensitive_write";
  description: string;
  minimumRole: string;
  riskLevel: "LOW" | "MODERATE" | "HIGH" | "CRITICAL_EXTERNAL";
  requiresApproval: boolean;
  timeoutMs: number;
  idempotencyBehavior: string;
}

function runStatusTone(status: AgentRunDto["status"]): StatusTone {
  switch (status) {
    case "SUCCEEDED":
      return "healthy";
    case "AWAITING_APPROVAL":
    case "PAUSED":
    case "PLANNING":
    case "RUNNING":
      return "warning";
    case "FAILED":
      return "error";
    case "CANCELLED":
    default:
      return "neutral";
  }
}

function riskBadgeVariant(risk: AgentRunDto["riskLevel"]): "neutral" | "warning" | "danger" {
  if (risk === "HIGH" || risk === "CRITICAL_EXTERNAL") return "danger";
  if (risk === "MODERATE") return "warning";
  return "neutral";
}

function isTerminal(status: AgentRunDto["status"]): boolean {
  return status === "SUCCEEDED" || status === "FAILED" || status === "CANCELLED";
}

export function AgentRunsPanel({
  workspaceId,
  initialRuns,
  toolCatalog,
  onPendingCountChange,
}: {
  workspaceId: string;
  initialRuns: AgentRunDto[];
  toolCatalog: ToolCatalogItemDto[];
  onPendingCountChange?: (count: number) => void;
}) {
  const [runs, setRuns] = React.useState<AgentRunDto[]>(initialRuns);
  const [activeRunId, setActiveRunId] = React.useState<string | null>(initialRuns[0]?.id ?? null);
  const [requestText, setRequestText] = React.useState("");
  const [autoExecuteLowRisk, setAutoExecuteLowRisk] = React.useState(false);
  const [isBusy, setIsBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);

  // Explicit gated financial entry helper (for easy manual & QA verification of HIGH-risk approvals)
  const [txAmount, setTxAmount] = React.useState("12.50");
  const [txCurrency, setTxCurrency] = React.useState("USD");
  const [txMerchant, setTxMerchant] = React.useState("");

  const activeRun = React.useMemo(
    () => runs.find((r) => r.id === activeRunId) ?? runs[0] ?? null,
    [runs, activeRunId],
  );

  React.useEffect(() => {
    const pendingCount = runs.reduce(
      (sum, r) =>
        sum + r.steps.filter((s) => s.approval && s.approval.decision === "PENDING").length,
      0,
    );
    onPendingCountChange?.(pendingCount);
  }, [runs, onPendingCountChange]);

  function upsertRun(updated: AgentRunDto) {
    setRuns((prev) => {
      const idx = prev.findIndex((r) => r.id === updated.id);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
    setActiveRunId(updated.id);
  }

  async function refreshRuns() {
    const res = await fetch(`/api/ai/runs?workspaceId=${encodeURIComponent(workspaceId)}`);
    if (res.ok) {
      const json = await res.json();
      setRuns((json.data?.items ?? []) as AgentRunDto[]);
    }
  }

  async function handleCreatePlan(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = requestText.trim();
    if (!trimmed || isBusy) return;
    setError(null);
    setStatusMsg(null);
    setIsBusy(true);
    try {
      const res = await fetch("/api/ai/runs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          requestText: trimmed,
          autoExecuteLowRisk,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Unable to create agent plan.");
        return;
      }
      const created = json.data as AgentRunDto;
      upsertRun(created);
      setRequestText("");
      setStatusMsg(
        created.status === "SUCCEEDED"
          ? "Plan completed and verified."
          : created.status === "AWAITING_APPROVAL"
            ? "Plan created — awaiting your explicit approval."
            : "Structured plan created. Review steps before running.",
      );
    } finally {
      setIsBusy(false);
    }
  }

  async function handleProposeGatedExpense(e: React.FormEvent) {
    e.preventDefault();
    if (isBusy) return;
    setError(null);
    setStatusMsg(null);
    setIsBusy(true);
    try {
      const merchant = txMerchant.trim() || "Manual Expense";
      const occurredAt = new Date().toISOString().slice(0, 10);
      const res = await fetch("/api/ai/runs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          requestText: `Record expense ${txAmount.trim()} ${txCurrency.trim().toUpperCase()} at ${merchant}`,
          autoExecuteLowRisk: false,
          explicitToolAction: {
            toolName: "finance.create_transaction",
            title: `Record expense: ${txAmount.trim()} ${txCurrency.trim().toUpperCase()} (${merchant})`,
            input: {
              type: "EXPENSE",
              amount: txAmount.trim(),
              currency: txCurrency.trim().toUpperCase(),
              merchant,
              occurredAt,
            },
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Unable to propose transaction action.");
        return;
      }
      upsertRun(json.data as AgentRunDto);
      setTxMerchant("");
      setStatusMsg("High-risk finance proposal created — review and approve exact hash below.");
    } finally {
      setIsBusy(false);
    }
  }

  async function callRunAction(
    runId: string,
    action: "resume" | "pause" | "cancel",
    successMsg: string,
  ) {
    if (isBusy) return;
    setError(null);
    setStatusMsg(null);
    setIsBusy(true);
    try {
      const res = await fetch(`/api/ai/runs/${runId}/${action}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? `Failed to ${action} run.`);
        return;
      }
      upsertRun(json.data as AgentRunDto);
      setStatusMsg(successMsg);
    } finally {
      setIsBusy(false);
    }
  }

  async function handleApprove(runId: string, approval: AgentApprovalDto) {
    if (isBusy) return;
    setError(null);
    setStatusMsg(null);
    setIsBusy(true);
    try {
      const res = await fetch(`/api/ai/runs/${runId}/approve`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          approvalId: approval.id,
          actionHash: approval.actionHash,
          confirm: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Approval rejected by server.");
        await refreshRuns();
        return;
      }
      const updated = json.data as AgentRunDto;
      upsertRun(updated);
      setStatusMsg(
        updated.status === "SUCCEEDED"
          ? "Approved action executed and verified."
          : `Run updated: ${updated.status}.`,
      );
    } finally {
      setIsBusy(false);
    }
  }

  async function handleReject(runId: string, approvalId: string) {
    if (isBusy) return;
    setError(null);
    setStatusMsg(null);
    setIsBusy(true);
    try {
      const res = await fetch(`/api/ai/runs/${runId}/reject`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId, approvalId, reason: "Rejected by user." }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Unable to reject approval.");
        return;
      }
      upsertRun(json.data as AgentRunDto);
      setStatusMsg("Proposed action rejected and run cancelled.");
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-5">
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

      <Card className="min-w-0">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ClipboardList className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
            Create structured execution plan
          </CardTitle>
          <CardDescription>
            Every plan uses strict Zod-validated tools, enforces server-side RBAC, re-fetches state
            to verify mutations, and requires exact SHA-256 hash-bound approval for HIGH-risk
            actions.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <form onSubmit={handleCreatePlan} className="grid gap-3">
            <div>
              <Label htmlFor="agent-request">Goal or action request</Label>
              <Textarea
                id="agent-request"
                rows={2}
                required
                value={requestText}
                onChange={(e) => setRequestText(e.target.value)}
                placeholder="e.g. Create a task called Prepare Q1 review, or Plan my week, or Summarize my spending"
                className="mt-1"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="auto-exec-low"
                  checked={autoExecuteLowRisk}
                  onCheckedChange={(checked) => setAutoExecuteLowRisk(Boolean(checked))}
                />
                <Label htmlFor="auto-exec-low" className="text-xs font-normal">
                  Auto-run LOW-risk steps (HIGH-risk always waits for approval)
                </Label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setRequestText("Plan my week")}
                >
                  Plan my week
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setRequestText("Summarize my spending")}
                >
                  Summarize spending
                </Button>
                <Button type="submit" size="sm" disabled={isBusy || !requestText.trim()}>
                  Create plan
                </Button>
              </div>
            </div>
          </form>

          <details className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
            <summary className="cursor-pointer text-xs font-medium text-[var(--text-primary)]">
              Propose gated finance entry (HIGH-risk approval flow)
            </summary>
            <form onSubmit={handleProposeGatedExpense} className="mt-3 grid gap-3 sm:grid-cols-4">
              <div>
                <Label htmlFor="agent-tx-amount" className="text-xs">
                  Amount
                </Label>
                <Input
                  id="agent-tx-amount"
                  required
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  className="mt-1 h-9 text-sm tabular-nums"
                />
              </div>
              <div>
                <Label htmlFor="agent-tx-currency" className="text-xs">
                  Currency
                </Label>
                <Input
                  id="agent-tx-currency"
                  required
                  maxLength={3}
                  value={txCurrency}
                  onChange={(e) => setTxCurrency(e.target.value)}
                  className="mt-1 h-9 text-sm uppercase"
                />
              </div>
              <div>
                <Label htmlFor="agent-tx-merchant" className="text-xs">
                  Merchant
                </Label>
                <Input
                  id="agent-tx-merchant"
                  placeholder="e.g. Cloud Host"
                  value={txMerchant}
                  onChange={(e) => setTxMerchant(e.target.value)}
                  className="mt-1 h-9 text-sm"
                />
              </div>
              <div className="flex items-end">
                <Button
                  type="submit"
                  variant="secondary"
                  size="sm"
                  disabled={isBusy}
                  className="w-full"
                >
                  Propose gated entry
                </Button>
              </div>
            </form>
          </details>

          <details className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-3">
            <summary className="cursor-pointer text-xs font-medium text-[var(--text-primary)]">
              Registered tool catalog ({toolCatalog.length} typed tools · external actions blocked
              until C3/E1)
            </summary>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {toolCatalog.map((tool) => (
                <li
                  key={tool.name}
                  className="min-w-0 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-mono font-medium text-[var(--text-primary)]">
                      {tool.name}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      <Badge variant={riskBadgeVariant(tool.riskLevel)}>{tool.riskLevel}</Badge>
                      {tool.requiresApproval ? (
                        <Badge variant="warning">Approval required</Badge>
                      ) : null}
                    </div>
                  </div>
                  <p className="mt-1 text-[var(--text-secondary)]">{tool.description}</p>
                  <p className="mt-1 font-mono text-[10px] text-[var(--text-tertiary)]">
                    Role: {tool.minimumRole}+ · Timeout: {Math.round(tool.timeoutMs / 1000)}s
                  </p>
                </li>
              ))}
            </ul>
          </details>
        </CardContent>
      </Card>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[280px_1fr]">
        {/* Runs list */}
        <Card className="flex min-w-0 flex-col gap-2 p-3">
          <div className="flex items-center justify-between px-1">
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Recent runs ({runs.length})
            </p>
            <Button type="button" variant="ghost" size="sm" onClick={refreshRuns}>
              Refresh
            </Button>
          </div>
          {runs.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-[var(--text-tertiary)]">
              No agent runs yet. Create a plan above to inspect steps and approvals.
            </p>
          ) : (
            <ul className="grid max-h-[520px] gap-1.5 overflow-y-auto">
              {runs.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => setActiveRunId(r.id)}
                    className={`w-full rounded-[var(--radius-md)] border p-2.5 text-left transition-colors ${
                      activeRun?.id === r.id
                        ? "border-[var(--accent-solid)] bg-[var(--accent-soft)]"
                        : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)]"
                    }`}
                  >
                    <p className="line-clamp-2 text-xs font-medium text-[var(--text-primary)]">
                      {r.requestText}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <StatusBadge tone={runStatusTone(r.status)} label={r.status} />
                      <Badge variant={riskBadgeVariant(r.riskLevel)}>{r.riskLevel}</Badge>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Active run inspector */}
        <Card className="min-w-0 p-4 sm:p-5">
          {!activeRun ? (
            <div className="py-12 text-center">
              <ShieldCheck
                className="mx-auto h-8 w-8 text-[var(--accent-solid)]"
                aria-hidden="true"
              />
              <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
                Select or create an execution plan
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Plans separate proposed steps, risk levels, approvals, and verified outcomes.
              </p>
            </div>
          ) : (
            <div className="grid min-w-0 gap-5">
              {/* Header & controls */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge tone={runStatusTone(activeRun.status)} label={activeRun.status} />
                    <Badge variant={riskBadgeVariant(activeRun.riskLevel)}>
                      Risk: {activeRun.riskLevel}
                    </Badge>
                    <Badge variant="neutral">Planner: {activeRun.plan.plannerMode}</Badge>
                  </div>
                  <h3 className="mt-2 break-words text-base font-semibold text-[var(--text-primary)]">
                    {activeRun.plan.goal}
                  </h3>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Steps executed: {activeRun.stepsExecuted} / {activeRun.maxSteps} · Expected:{" "}
                    {activeRun.plan.expectedOutcome}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeRun.status === "PAUSED" ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => callRunAction(activeRun.id, "resume", "Plan executed.")}
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      Run plan
                    </Button>
                  ) : null}
                  {activeRun.status === "AWAITING_APPROVAL" || activeRun.status === "RUNNING" ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => callRunAction(activeRun.id, "pause", "Run paused.")}
                    >
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      Pause
                    </Button>
                  ) : null}
                  {!isTerminal(activeRun.status) ? (
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => callRunAction(activeRun.id, "cancel", "Run cancelled.")}
                    >
                      <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                      Cancel run
                    </Button>
                  ) : null}
                </div>
              </div>

              {/* Risk warnings */}
              {activeRun.plan.risks && activeRun.plan.risks.length > 0 ? (
                <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[#f5d59c] bg-[var(--warning-soft)] px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]"
                    aria-hidden="true"
                  />
                  <ul className="grid gap-1">
                    {activeRun.plan.risks.map((risk, idx) => (
                      <li key={idx}>{risk}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {activeRun.errorMessage ? (
                <div
                  role="alert"
                  className="rounded-[var(--radius-md)] border border-[#f6c4c4] bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs text-[var(--danger-hover)]"
                >
                  <strong>{activeRun.errorCode ?? "ERROR"}:</strong> {activeRun.errorMessage}
                </div>
              ) : null}

              {/* Plan metadata */}
              <div className="grid gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-xs sm:grid-cols-2">
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--text-primary)]">Assumptions</p>
                  <ul className="mt-1 list-disc pl-4 text-[var(--text-secondary)]">
                    {activeRun.plan.assumptions.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--text-primary)]">Verification method</p>
                  <p className="mt-1 text-[var(--text-secondary)]">
                    {activeRun.plan.verificationMethod}
                  </p>
                </div>
              </div>

              {/* Steps */}
              <div className="grid min-w-0 gap-3">
                {activeRun.steps.map((step) => (
                  <div
                    key={step.id}
                    className="min-w-0 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[var(--text-secondary)]">
                            #{step.sequence}
                          </span>
                          <span className="font-mono text-xs font-medium text-[var(--accent-solid)]">
                            {step.toolName}
                          </span>
                          <Badge variant={riskBadgeVariant(step.riskLevel)}>{step.riskLevel}</Badge>
                        </div>
                        <p className="mt-1 break-words text-sm font-medium text-[var(--text-primary)]">
                          {step.title}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge
                          tone={
                            step.status === "SUCCEEDED"
                              ? "healthy"
                              : step.status === "FAILED"
                                ? "error"
                                : step.status === "AWAITING_APPROVAL"
                                  ? "warning"
                                  : "neutral"
                          }
                          label={step.status}
                        />
                        {step.verificationStatus ? (
                          <Badge
                            variant={
                              step.verificationStatus === "VERIFIED"
                                ? "success"
                                : step.verificationStatus === "FAILED"
                                  ? "danger"
                                  : "neutral"
                            }
                          >
                            {step.verificationStatus}
                          </Badge>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-[var(--text-tertiary)]">
                          Input summary (redacted)
                        </p>
                        <pre className="mt-1 max-w-full overflow-x-auto rounded-[var(--radius-sm)] bg-[var(--surface-subtle)] p-2 font-mono text-[11px] text-[var(--text-secondary)]">
                          {JSON.stringify(step.inputSummary, null, 2)}
                        </pre>
                      </div>
                      {step.outputSummary ? (
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium text-[var(--text-tertiary)]">
                            Output summary (redacted)
                          </p>
                          <pre className="mt-1 max-w-full overflow-x-auto rounded-[var(--radius-sm)] bg-[var(--surface-subtle)] p-2 font-mono text-[11px] text-[var(--text-secondary)]">
                            {JSON.stringify(step.outputSummary, null, 2)}
                          </pre>
                        </div>
                      ) : null}
                    </div>

                    {step.verificationNote ? (
                      <p className="mt-2 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                        {step.verificationStatus === "VERIFIED" ? (
                          <CheckCircle2
                            className="h-3.5 w-3.5 shrink-0 text-[var(--success)]"
                            aria-hidden="true"
                          />
                        ) : step.verificationStatus === "FAILED" ? (
                          <XCircle
                            className="h-3.5 w-3.5 shrink-0 text-[var(--danger)]"
                            aria-hidden="true"
                          />
                        ) : null}
                        <span className="break-words">{step.verificationNote}</span>
                      </p>
                    ) : null}

                    {/* Hash-bound Approval Panel */}
                    {step.approval ? (
                      <div className="mt-4 rounded-[var(--radius-md)] border border-[#f5d59c] bg-[var(--warning-soft)] p-3.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                            <ShieldAlert
                              className="h-4 w-4 text-[var(--warning)]"
                              aria-hidden="true"
                            />
                            Approval required · {step.approval.decision}
                          </p>
                          <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                            Hash: {step.approval.actionHash.slice(0, 12)}…
                          </span>
                        </div>
                        <dl className="mt-2 grid gap-1.5 text-[var(--text-primary)]">
                          <div>
                            <dt className="inline font-semibold">Action: </dt>
                            <dd className="inline break-words">{step.approval.summary}</dd>
                          </div>
                          <div>
                            <dt className="inline font-semibold">Target: </dt>
                            <dd className="inline break-words">{step.approval.destination}</dd>
                          </div>
                          <div>
                            <dt className="inline font-semibold">Affected data: </dt>
                            <dd className="inline">{step.approval.affectedData}</dd>
                          </div>
                          <div>
                            <dt className="inline font-semibold">Risk: </dt>
                            <dd className="inline">{step.approval.riskExplanation}</dd>
                          </div>
                          <div>
                            <dt className="inline font-semibold">Expires: </dt>
                            <dd className="inline font-mono">
                              {new Date(step.approval.expiresAt).toLocaleString()}
                            </dd>
                          </div>
                        </dl>

                        {step.approval.decision === "PENDING" ? (
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => handleApprove(activeRun.id, step.approval!)}
                            >
                              Approve exact action
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => handleReject(activeRun.id, step.approval!.id)}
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
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
