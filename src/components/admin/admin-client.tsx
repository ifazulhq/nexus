"use client";

import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusBadge } from "@/components/shared/status-badge";

interface AdminSnapshotDto {
  health: {
    database: { status: string; latencyMs?: number };
    redisConfigured: boolean;
    stripeConfigured: boolean;
  };
  counts: {
    users: number;
    workspaces: number;
    documents: number;
    storageBytes: number;
    monthlyAiCalls: number;
    monthlyAiTokens: number;
    monthlyAiEstimatedUsd: number;
  };
  failedJobs: Array<{
    id: string;
    status: string;
    errorSummary: string;
    startedAt: string | null;
    finishedAt: string | null;
  }>;
  integrationErrors: Array<{
    id: string;
    provider: string;
    status: string;
    lastError: string;
    updatedAt: string;
  }>;
  flags: Array<{
    key: string;
    description: string;
    enabled: boolean;
    updatedBy: string | null;
    updatedAt: string;
  }>;
  recentAudits: Array<{
    id: string;
    action: string;
    entityType: string;
    result: string;
    createdAt: string;
  }>;
  privacyBoundary: string;
}

export function AdminClient({ initialData }: { initialData: AdminSnapshotDto }) {
  const [data, setData] = React.useState<AdminSnapshotDto>(initialData);
  const [busy, setBusy] = React.useState(false);
  const [banner, setBanner] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);

  async function handleToggleFlag(key: string, enabled: boolean) {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/flags/${encodeURIComponent(key)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: `Failed to update flag (${res.status}).` });
        return;
      }
      const updated = (
        (await res.json()) as {
          data: AdminSnapshotDto["flags"][number];
        }
      ).data;
      setData((prev) => ({
        ...prev,
        flags: prev.flags.map((f) => (f.key === key ? updated : f)),
      }));
      setBanner({ tone: "ok", text: `Flag "${key}" set to ${enabled ? "ON" : "OFF"}.` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Ops Admin
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            System health, aggregate quotas, failed job metadata, and feature flags.
          </p>
        </div>
        <StatusBadge
          tone={data.health.database.status === "healthy" ? "healthy" : "warning"}
          label={`DB ${data.health.database.status}`}
        />
      </div>

      <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        <strong className="text-[var(--text-primary)]">Privacy boundary:</strong>{" "}
        {data.privacyBoundary}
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

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Users / Workspaces</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {data.counts.users} / {data.counts.workspaces}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Monthly AI tokens</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {data.counts.monthlyAiTokens.toLocaleString()}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Est. AI cost (USD)</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              ${data.counts.monthlyAiEstimatedUsd.toFixed(4)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Stored files / bytes</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {data.counts.documents} ({(data.counts.storageBytes / 1024).toFixed(0)} KB)
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Feature flags</CardTitle>
          <CardDescription>Toggle operational controls safely (audited).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {data.flags.map((f) => (
            <div
              key={f.key}
              className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
            >
              <div>
                <p className="font-mono text-xs font-medium text-[var(--text-primary)]">{f.key}</p>
                <p className="text-xs text-[var(--text-secondary)]">{f.description}</p>
              </div>
              <Checkbox
                aria-label={`Toggle ${f.key}`}
                checked={f.enabled}
                disabled={busy}
                onCheckedChange={(c) => handleToggleFlag(f.key, c === true)}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent failed/canceled jobs</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {data.failedJobs.map((j) => (
              <div key={j.id} className="rounded border border-[var(--border)] p-2">
                <span className="font-mono">{j.id}</span> ·{" "}
                <Badge variant="neutral">{j.status}</Badge>
                {j.errorSummary ? (
                  <p className="mt-1 text-[var(--text-secondary)]">{j.errorSummary}</p>
                ) : null}
              </div>
            ))}
            {data.failedJobs.length === 0 ? (
              <p className="text-[var(--text-secondary)]">No failed jobs.</p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Audit trail metadata</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 text-xs">
            {data.recentAudits.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono">{a.action}</span>
                <span className="text-[var(--text-secondary)]">
                  {a.entityType} · {a.result}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
