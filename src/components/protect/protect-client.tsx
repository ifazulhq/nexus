"use client";

import * as React from "react";
import { Laptop, PlugZap, SearchCheck, ShieldAlert, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";

interface ProtectSnapshotDto {
  connectedApps: Array<{
    id: string;
    provider: string;
    displayName: string;
    accountEmail: string | null;
    status: string;
    lastSyncedAt: string | null;
    scopes: Array<{ scope: string; explanation: string }>;
  }>;
  sessions: Array<{
    id: string;
    ipAddress: string | null;
    userAgent: string | null;
    createdAt: string;
    expiresAt: string;
    isCurrent: boolean;
  }>;
  analyses: Array<{
    id: string;
    targetType: string;
    targetValue: string;
    riskLevel: "LOW" | "MEDIUM" | "HIGH";
    score: number;
    indicators: unknown[];
    guidance: string;
    source: string;
    createdAt: string;
  }>;
  disclaimers: {
    threatIntel: string;
    passwordManager: string;
  };
}

function riskTone(level: "LOW" | "MEDIUM" | "HIGH"): StatusTone {
  if (level === "HIGH") return "error";
  if (level === "MEDIUM") return "warning";
  return "healthy";
}

export function ProtectClient({
  workspaceId,
  initialData,
}: {
  workspaceId: string;
  initialData: ProtectSnapshotDto;
}) {
  const [data, setData] = React.useState<ProtectSnapshotDto>(initialData);
  const [targetType, setTargetType] = React.useState<"url" | "message">("url");
  const [targetValue, setTargetValue] = React.useState("");
  const [banner, setBanner] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = React.useState(false);

  async function readError(res: Response): Promise<string> {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    return body?.error?.message ?? `Request failed (${res.status}).`;
  }

  async function refresh() {
    const res = await fetch(`/api/protect?workspaceId=${encodeURIComponent(workspaceId)}`);
    if (res.ok) setData(((await res.json()) as { data: ProtectSnapshotDto }).data);
  }

  async function handleAnalyze(e: React.FormEvent) {
    e.preventDefault();
    if (!targetValue.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/protect/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          targetType,
          targetValue: targetValue.trim(),
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setTargetValue("");
      setBanner({ tone: "ok", text: "Heuristic safety analysis recorded." });
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeSession(id: string) {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/protect/sessions/${id}?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setBanner({ tone: "ok", text: "Session revoked." });
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnectApp(id: string) {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/integrations/connections/${id}?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setBanner({ tone: "ok", text: "Integration disconnected and tokens wiped." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Protect
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            App permission inventory, active sessions, and heuristic phishing/link checks.
          </p>
        </div>
        <StatusBadge tone="neutral" label="External threat feeds not configured" />
      </div>

      <div className="space-y-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        <p>
          <strong className="text-[var(--text-primary)]">Safety boundary:</strong>{" "}
          {data.disclaimers.threatIntel}
        </p>
        <p>{data.disclaimers.passwordManager}</p>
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

      <Tabs defaultValue="analyzer" className="space-y-5">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 sm:w-fit">
          <TabsTrigger value="analyzer" className="gap-1.5">
            <SearchCheck className="h-3.5 w-3.5" aria-hidden="true" />
            URL & Message Check
          </TabsTrigger>
          <TabsTrigger value="apps" className="gap-1.5">
            <PlugZap className="h-3.5 w-3.5" aria-hidden="true" />
            Connected Apps ({data.connectedApps.length})
          </TabsTrigger>
          <TabsTrigger value="sessions" className="gap-1.5">
            <Laptop className="h-3.5 w-3.5" aria-hidden="true" />
            Sessions ({data.sessions.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="analyzer" className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Analyze suspicious URL or message</CardTitle>
              <CardDescription>
                Checks IP hosts, punycode look-alikes, userinfo tricks, brand impersonation, and
                urgency/credential cues.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAnalyze} className="grid gap-3">
                <div className="flex flex-wrap gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="protect-type">Check type</Label>
                    <select
                      id="protect-type"
                      value={targetType}
                      onChange={(e) => setTargetType(e.target.value as "url" | "message")}
                      className="h-9 min-w-[140px] rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm text-[var(--text-primary)]"
                    >
                      <option value="url">URL</option>
                      <option value="message">Message text</option>
                    </select>
                  </div>
                  <div className="min-w-[200px] flex-1 space-y-1">
                    <Label htmlFor="protect-target">Input</Label>
                    <Input
                      id="protect-target"
                      value={targetValue}
                      onChange={(e) => setTargetValue(e.target.value)}
                      placeholder={
                        targetType === "url"
                          ? "https://example.com/login"
                          : "Paste suspicious SMS or email text..."
                      }
                      required
                    />
                  </div>
                </div>
                <Button type="submit" disabled={busy} className="w-fit">
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  Analyze risk
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="grid gap-3">
            {data.analyses.map((item) => (
              <Card key={item.id} role="article" aria-label={item.targetValue}>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="truncate text-sm font-mono">{item.targetValue}</CardTitle>
                    <div className="flex items-center gap-2">
                      <Badge variant="neutral">Score {item.score}/100</Badge>
                      <StatusBadge tone={riskTone(item.riskLevel)} label={item.riskLevel} />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-[var(--text-secondary)]">
                  <p>{item.guidance}</p>
                  {Array.isArray(item.indicators) && item.indicators.length > 0 ? (
                    <ul className="list-disc space-y-0.5 pl-5">
                      {(item.indicators as Array<{ code: string; evidence: string }>).map(
                        (ind, i) => (
                          <li key={i}>
                            <strong className="text-[var(--text-primary)]">{ind.code}:</strong>{" "}
                            {ind.evidence}
                          </li>
                        ),
                      )}
                    </ul>
                  ) : null}
                </CardContent>
              </Card>
            ))}
            {data.analyses.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center text-sm text-[var(--text-secondary)]">
                  No analyses run yet.
                </CardContent>
              </Card>
            ) : null}
          </div>
        </TabsContent>

        <TabsContent value="apps" className="grid gap-4">
          {data.connectedApps.map((app) => (
            <Card key={app.id}>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{app.displayName}</CardTitle>
                    <CardDescription>
                      {app.accountEmail ?? app.provider} · {app.status}
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => handleDisconnectApp(app.id)}
                  >
                    Revoke & disconnect
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                  {app.scopes.map((s) => (
                    <li key={s.scope}>
                      <code className="rounded bg-[var(--surface-muted)] px-1 font-mono">
                        {s.scope}
                      </code>{" "}
                      — {s.explanation}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
          {data.connectedApps.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center text-sm text-[var(--text-secondary)]">
                No external apps connected in this workspace.
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>

        <TabsContent value="sessions" className="grid gap-3">
          {data.sessions.map((s) => (
            <Card key={s.id}>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium text-[var(--text-primary)]">
                    {s.userAgent || "Browser session"}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    IP: {s.ipAddress ?? "unknown"} · Created {s.createdAt.slice(0, 10)} · Expires{" "}
                    {s.expiresAt.slice(0, 10)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => handleRevokeSession(s.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Revoke
                </Button>
              </CardContent>
            </Card>
          ))}
        </TabsContent>
      </Tabs>
    </div>
  );
}
