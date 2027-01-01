"use client";

import * as React from "react";
import { FolderOpen, Pause, Play, Plus, Rocket, ShieldCheck, Square, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";

interface AutopilotStepDto {
  id: string;
  stepIndex: number;
  toolName: string;
  description: string;
  input: unknown;
  riskTier: "LOW" | "MODERATE" | "HIGH" | "CRITICAL";
  requiresApproval: boolean;
  approvalHash: string | null;
  approvedAt: string | null;
  status: string;
  output: unknown;
  verificationNote: string | null;
  injectionSignals: string[];
  errorMessage: string | null;
}

interface AutopilotRunDto {
  id: string;
  mode: string;
  requestText: string;
  planSummary: string | null;
  status: string;
  currentStepIndex: number;
  verifiedResult: unknown;
  errorMessage: string | null;
  createdAt: string;
  steps: AutopilotStepDto[];
}

interface AutopilotSnapshotDto {
  grants: Array<{
    id: string;
    scopeType: "DIRECTORY" | "DOMAIN";
    scopeValue: string;
    permissionLevel: string;
    expiresAt: string | null;
    createdAt: string;
  }>;
  runs: AutopilotRunDto[];
  sandboxFiles: Array<{ path: string; kind: "file" | "dir"; sizeBytes: number }>;
  desktopCompanionNote: string;
}

function runStatusTone(status: string): StatusTone {
  if (status === "SUCCEEDED") return "healthy";
  if (status === "FAILED" || status === "CANCELLED") return "error";
  if (status === "AWAITING_APPROVAL" || status === "PAUSED" || status === "RUNNING") {
    return "warning";
  }
  return "neutral";
}

function riskTone(tier: AutopilotStepDto["riskTier"]): StatusTone {
  if (tier === "CRITICAL" || tier === "HIGH") return "error";
  if (tier === "MODERATE") return "warning";
  return "healthy";
}

type ToolChoice =
  | "file.write"
  | "file.list"
  | "file.create_folder"
  | "file.read"
  | "file.find_duplicates"
  | "file.delete"
  | "browser.fetch_public";

export function AutopilotClient({
  workspaceId,
  initialData,
}: {
  workspaceId: string;
  initialData: AutopilotSnapshotDto;
}) {
  const [data, setData] = React.useState<AutopilotSnapshotDto>(initialData);
  const [banner, setBanner] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = React.useState(false);

  // Plan builder
  const [mode, setMode] = React.useState<"ASK" | "PLAN" | "PREPARE" | "EXECUTE" | "MONITOR">(
    "PREPARE",
  );
  const [requestText, setRequestText] = React.useState("");
  const [toolName, setToolName] = React.useState<ToolChoice>("file.write");
  const [targetPath, setTargetPath] = React.useState("notes/summary.md");
  const [fileContent, setFileContent] = React.useState("Meeting summary");

  // Scope grant form
  const [scopeType, setScopeType] = React.useState<"DOMAIN" | "DIRECTORY">("DOMAIN");
  const [scopeValue, setScopeValue] = React.useState("");

  async function readError(res: Response): Promise<string> {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    return body?.error?.message ?? `Request failed (${res.status}).`;
  }

  async function refresh() {
    const res = await fetch(`/api/autopilot?workspaceId=${encodeURIComponent(workspaceId)}`);
    if (res.ok) setData(((await res.json()) as { data: AutopilotSnapshotDto }).data);
  }

  async function handleCreateRun(e: React.FormEvent) {
    e.preventDefault();
    if (!requestText.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const input: Record<string, unknown> =
        toolName === "browser.fetch_public"
          ? { url: targetPath.trim() }
          : toolName === "file.write"
            ? { path: targetPath.trim(), content: fileContent }
            : toolName === "file.list"
              ? { dir: targetPath.trim() || "." }
              : toolName === "file.find_duplicates"
                ? {}
                : { path: targetPath.trim() };

      const res = await fetch("/api/autopilot/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          mode,
          requestText: requestText.trim(),
          steps: [
            {
              toolName,
              description: `Execute ${toolName}${targetPath.trim() ? ` on ${targetPath.trim()}` : ""}`,
              input,
            },
          ],
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setRequestText("");
      setBanner({ tone: "ok", text: "Autopilot plan created. Review risk tier before running." });
    } finally {
      setBusy(false);
    }
  }

  async function handleControl(runId: string, action: "start" | "pause" | "resume" | "cancel") {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/autopilot/runs/${runId}/control`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, action }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setBanner({ tone: "ok", text: `Run action "${action}" processed.` });
    } finally {
      setBusy(false);
    }
  }

  async function handleApprove(
    runId: string,
    step: AutopilotStepDto,
    decision: "approve" | "reject",
  ) {
    if (!step.approvalHash) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/autopilot/runs/${runId}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          stepIndex: step.stepIndex,
          approvalHash: step.approvalHash,
          decision,
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setBanner({ tone: "ok", text: `Step ${decision === "approve" ? "approved" : "rejected"}.` });
    } finally {
      setBusy(false);
    }
  }

  async function handleGrantScope(e: React.FormEvent) {
    e.preventDefault();
    if (!scopeValue.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/autopilot/scopes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          scopeType,
          scopeValue: scopeValue.trim(),
          permissionLevel: "READ",
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setScopeValue("");
      setBanner({ tone: "ok", text: "Scope grant saved." });
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeScope(id: string) {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/autopilot/scopes/${id}?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setBanner({ tone: "ok", text: "Scope grant revoked." });
    } finally {
      setBusy(false);
    }
  }

  const anyActive = data.runs.some((r) => r.status === "RUNNING");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Autopilot
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Permissioned orchestrator, scoped file agent, and allowlisted read-only browser agent.
          </p>
        </div>
        <div aria-live="polite">
          <StatusBadge
            tone={anyActive ? "warning" : "neutral"}
            label={anyActive ? "Autopilot active" : "Autopilot idle"}
          />
        </div>
      </div>

      <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        <strong className="text-[var(--text-primary)]">Scope boundary:</strong>{" "}
        {data.desktopCompanionNote}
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

      <Tabs defaultValue="runs" className="space-y-5">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 sm:w-fit">
          <TabsTrigger value="runs" className="gap-1.5">
            <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
            Runs & Controls
          </TabsTrigger>
          <TabsTrigger value="files" className="gap-1.5">
            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
            Scoped Files ({data.sandboxFiles.length})
          </TabsTrigger>
          <TabsTrigger value="scopes" className="gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Permissions ({data.grants.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="runs" className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Plan an Autopilot run</CardTitle>
              <CardDescription>
                LOW/MODERATE steps run inside your sandbox. HIGH/CRITICAL steps (move/delete)
                require SHA-256 hash-bound approval.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateRun} className="grid gap-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label htmlFor="ap-mode">Mode</Label>
                    <select
                      id="ap-mode"
                      value={mode}
                      onChange={(e) => setMode(e.target.value as typeof mode)}
                      className="h-9 w-full min-w-0 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm"
                    >
                      <option value="ASK">Ask</option>
                      <option value="PLAN">Plan</option>
                      <option value="PREPARE">Prepare</option>
                      <option value="EXECUTE">Execute</option>
                      <option value="MONITOR">Monitor</option>
                    </select>
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="ap-request">Request</Label>
                    <Input
                      id="ap-request"
                      value={requestText}
                      onChange={(e) => setRequestText(e.target.value)}
                      placeholder="Create a summary note inside notes/summary.md"
                      required
                    />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="ap-tool">Action tool</Label>
                    <select
                      id="ap-tool"
                      value={toolName}
                      onChange={(e) => setToolName(e.target.value as ToolChoice)}
                      className="h-9 w-full min-w-0 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm"
                    >
                      <option value="file.write">file.write (MODERATE)</option>
                      <option value="file.list">file.list (LOW)</option>
                      <option value="file.create_folder">file.create_folder (MODERATE)</option>
                      <option value="file.read">file.read (LOW)</option>
                      <option value="file.find_duplicates">file.find_duplicates (LOW)</option>
                      <option value="file.delete">file.delete (CRITICAL — approval)</option>
                      <option value="browser.fetch_public">
                        browser.fetch_public (LOW — allowlist)
                      </option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="ap-target">
                      {toolName === "browser.fetch_public" ? "HTTPS URL" : "Relative sandbox path"}
                    </Label>
                    <Input
                      id="ap-target"
                      value={targetPath}
                      onChange={(e) => setTargetPath(e.target.value)}
                      placeholder={
                        toolName === "browser.fetch_public"
                          ? "https://example.com"
                          : "notes/summary.md"
                      }
                    />
                  </div>
                </div>
                {toolName === "file.write" ? (
                  <div className="space-y-1">
                    <Label htmlFor="ap-content">File content</Label>
                    <textarea
                      id="ap-content"
                      rows={2}
                      value={fileContent}
                      onChange={(e) => setFileContent(e.target.value)}
                      className="w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] p-2.5 text-sm"
                    />
                  </div>
                ) : null}
                <Button type="submit" disabled={busy} className="w-fit">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create plan
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="grid gap-4">
            {data.runs.map((run) => (
              <Card key={run.id} role="article" aria-label={run.requestText}>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">{run.requestText}</CardTitle>
                      <CardDescription>
                        Mode: {run.mode} · {run.planSummary}
                      </CardDescription>
                    </div>
                    <StatusBadge tone={runStatusTone(run.status)} label={run.status} />
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {run.status === "PLAN_READY" ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleControl(run.id, "start")}
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        Start run
                      </Button>
                    ) : null}
                    {run.status === "PAUSED" ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleControl(run.id, "resume")}
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        Resume
                      </Button>
                    ) : null}
                    {run.status === "PLAN_READY" ||
                    run.status === "AWAITING_APPROVAL" ||
                    run.status === "RUNNING" ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleControl(run.id, "pause")}
                      >
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        Pause
                      </Button>
                    ) : null}
                    {run.status !== "SUCCEEDED" &&
                    run.status !== "FAILED" &&
                    run.status !== "CANCELLED" ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleControl(run.id, "cancel")}
                      >
                        <Square className="h-3.5 w-3.5" aria-hidden="true" />
                        Cancel
                      </Button>
                    ) : null}
                  </div>

                  <ul className="space-y-2">
                    {run.steps.map((step) => (
                      <li
                        key={step.id}
                        className="space-y-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-[var(--text-primary)]">
                            {step.stepIndex + 1}. {step.toolName} — {step.description}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <StatusBadge tone={riskTone(step.riskTier)} label={step.riskTier} />
                            <Badge variant="neutral">{step.status}</Badge>
                          </div>
                        </div>
                        {step.verificationNote ? (
                          <p className="text-emerald-700">{step.verificationNote}</p>
                        ) : null}
                        {step.errorMessage ? (
                          <p className="text-red-700">{step.errorMessage}</p>
                        ) : null}
                        {step.injectionSignals.length > 0 ? (
                          <p className="text-amber-700">
                            Prompt-injection signals neutralized: {step.injectionSignals.join(", ")}
                          </p>
                        ) : null}
                        {step.requiresApproval && step.status === "AWAITING_APPROVAL" ? (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <span className="font-mono text-[10px] text-[var(--text-tertiary)]">
                              Hash: {step.approvalHash?.slice(0, 14)}…
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              disabled={busy}
                              onClick={() => handleApprove(run.id, step, "approve")}
                            >
                              Approve step
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              disabled={busy}
                              onClick={() => handleApprove(run.id, step, "reject")}
                            >
                              Reject
                            </Button>
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))}
            {data.runs.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center text-sm text-[var(--text-secondary)]">
                  No Autopilot runs yet.
                </CardContent>
              </Card>
            ) : null}
          </div>
        </TabsContent>

        <TabsContent value="files">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Sandbox directory</CardTitle>
              <CardDescription>
                Strictly isolated under <code>.nexus-autopilot/&lt;workspace&gt;/&lt;user&gt;</code>
                .
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.sandboxFiles.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">
                  Sandbox is empty. Run a <code>file.write</code> or <code>file.create_folder</code>{" "}
                  plan to create scoped files.
                </p>
              ) : (
                <ul className="space-y-1.5 text-sm">
                  {data.sandboxFiles.map((f) => (
                    <li
                      key={f.path}
                      className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2"
                    >
                      <span className="font-mono text-xs">{f.path}</span>
                      <Badge variant="neutral">
                        {f.kind === "dir" ? "folder" : `${f.sizeBytes} B`}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="scopes" className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Grant domain or directory scope</CardTitle>
              <CardDescription>
                Browser agent refuses all hosts not explicitly listed here.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleGrantScope} className="flex flex-wrap gap-2">
                <select
                  aria-label="Scope type"
                  value={scopeType}
                  onChange={(e) => setScopeType(e.target.value as "DOMAIN" | "DIRECTORY")}
                  className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm"
                >
                  <option value="DOMAIN">Public HTTPS domain</option>
                  <option value="DIRECTORY">Directory</option>
                </select>
                <Input
                  aria-label="Scope value"
                  className="min-w-[180px] flex-1"
                  value={scopeValue}
                  onChange={(e) => setScopeValue(e.target.value)}
                  placeholder={scopeType === "DOMAIN" ? "example.com" : "notes"}
                  required
                />
                <Button type="submit" size="sm" disabled={busy}>
                  Grant scope
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Active grants ({data.grants.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {data.grants.map((g) => (
                <div
                  key={g.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                >
                  <span>
                    <Badge variant="neutral" className="mr-2">
                      {g.scopeType}
                    </Badge>
                    <span className="font-mono text-xs">{g.scopeValue}</span>
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => handleRevokeScope(g.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Revoke
                  </Button>
                </div>
              ))}
              {data.grants.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">No active grants yet.</p>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
