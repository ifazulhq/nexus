"use client";

import * as React from "react";
import { KeyRound, Plug, RefreshCw, ShieldCheck, Unplug } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";

export interface IntegrationProviderView {
  id: string;
  name: string;
  category: "calendar_email" | "storage" | "productivity";
  description: string;
  implemented: boolean;
  configured: boolean;
  supportsWebhooks: boolean;
  requiredEnvKeys: string[];
  scopes: Array<{ scope: string; explanation: string }>;
  docsNote: string;
  connection: {
    id: string;
    provider: string;
    displayName: string;
    accountEmail: string | null;
    status: string;
    scopes: string[];
    expiresAt: string | null;
    lastSyncedAt: string | null;
    lastError: string | null;
    syncedItemCount: number;
    hasSyncCursor: boolean;
    updatedAt: string;
  } | null;
  effectiveStatus: string;
}

const CATEGORY_LABELS: Record<IntegrationProviderView["category"], string> = {
  calendar_email: "Calendar & Email",
  storage: "Cloud Storage",
  productivity: "Productivity & Developer",
};

function statusTone(status: string): StatusTone {
  switch (status) {
    case "HEALTHY":
    case "CONNECTED":
      return "healthy";
    case "SYNCING":
    case "AUTHORIZATION_STARTED":
    case "NEEDS_REAUTH":
      return "warning";
    case "ERROR":
      return "error";
    case "NOT_CONFIGURED":
    case "NOT_CONNECTED":
    case "DISCONNECTED":
    default:
      return "neutral";
  }
}

function statusLabel(status: string): string {
  return status
    .toLowerCase()
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function IntegrationsClient({
  workspaceId,
  initialEncryptionReady,
  initialProviders,
  initialConnectedProvider,
  initialErrorCode,
}: {
  workspaceId: string;
  initialEncryptionReady: boolean;
  initialProviders: IntegrationProviderView[];
  initialConnectedProvider: string | null;
  initialErrorCode: string | null;
}) {
  const [encryptionReady, setEncryptionReady] = React.useState(initialEncryptionReady);
  const [providers, setProviders] = React.useState(initialProviders);
  const [consentProvider, setConsentProvider] = React.useState<IntegrationProviderView | null>(
    null,
  );
  const [consentChecked, setConsentChecked] = React.useState(false);
  const [disconnectTarget, setDisconnectTarget] = React.useState<IntegrationProviderView | null>(
    null,
  );
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(
    initialErrorCode ? `OAuth flow returned: ${initialErrorCode}` : null,
  );
  const [statusMsg, setStatusMsg] = React.useState<string | null>(
    initialConnectedProvider ? `Connected ${initialConnectedProvider} successfully.` : null,
  );

  async function refresh() {
    const res = await fetch(`/api/integrations?workspaceId=${encodeURIComponent(workspaceId)}`);
    if (res.ok) {
      const json = await res.json();
      setEncryptionReady(Boolean(json.data.encryptionReady));
      setProviders(json.data.providers as IntegrationProviderView[]);
    }
  }

  async function handleConfirmConnect() {
    if (!consentProvider || !consentChecked) return;
    setError(null);
    setStatusMsg(null);
    setBusyId(consentProvider.id);
    try {
      const res = await fetch(`/api/integrations/${consentProvider.id}/connect`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId, consentAcknowledged: true }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Unable to start OAuth authorization.");
        return;
      }
      const authUrl = json.data?.authorizationUrl as string | undefined;
      if (authUrl) {
        window.location.assign(authUrl);
      }
    } finally {
      setBusyId(null);
      setConsentProvider(null);
      setConsentChecked(false);
    }
  }

  async function handleSync(provider: IntegrationProviderView) {
    if (!provider.connection) return;
    setError(null);
    setStatusMsg(null);
    setBusyId(provider.id);
    try {
      const res = await fetch(`/api/integrations/connections/${provider.connection.id}/sync`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Sync failed.");
        await refresh();
        return;
      }
      setStatusMsg(json.data.note ?? "Sync completed.");
      await refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDisconnect() {
    if (!disconnectTarget?.connection) return;
    setError(null);
    setStatusMsg(null);
    setBusyId(disconnectTarget.id);
    try {
      const res = await fetch(
        `/api/integrations/connections/${disconnectTarget.connection.id}?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setError(json?.error?.message ?? "Disconnect failed.");
        return;
      }
      setStatusMsg(`Disconnected ${disconnectTarget.name} and wiped encrypted tokens.`);
      setDisconnectTarget(null);
      await refresh();
    } finally {
      setBusyId(null);
    }
  }

  const grouped: Record<IntegrationProviderView["category"], IntegrationProviderView[]> = {
    calendar_email: [],
    storage: [],
    productivity: [],
  };
  for (const p of providers) {
    grouped[p.category].push(p);
  }

  return (
    <div className="grid min-w-0 gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Integrations
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Least-privilege OAuth connections with AES-256-GCM encrypted token storage, incremental
            cursor sync, and instant revocation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            tone={encryptionReady ? "healthy" : "warning"}
            label={encryptionReady ? "AES-256-GCM ready" : "ENCRYPTION_KEY missing"}
          />
          <Button type="button" variant="secondary" size="sm" onClick={refresh}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        <KeyRound
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-solid)]"
          aria-hidden="true"
        />
        <p>
          Every connected provider uses minimum read-only scopes, PKCE S256 verification, and
          per-user/workspace AAD-bound AES-256-GCM encryption. Providers without OAuth credentials
          honestly display <strong className="text-[var(--text-primary)]">Not configured</strong> —
          no simulated connections or sample records are shown.
        </p>
      </div>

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

      {(Object.keys(grouped) as Array<IntegrationProviderView["category"]>).map((cat) => (
        <section key={cat} className="grid min-w-0 gap-3">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            {CATEGORY_LABELS[cat]}
          </h2>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {grouped[cat].map((provider) => {
              const isConnected =
                provider.connection &&
                provider.connection.status !== "DISCONNECTED" &&
                provider.connection.status !== "NOT_CONNECTED";

              return (
                <Card key={provider.id} className="flex min-w-0 flex-col justify-between">
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Plug
                          className="h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                          aria-hidden="true"
                        />
                        <CardTitle className="text-sm font-semibold">{provider.name}</CardTitle>
                      </div>
                      <StatusBadge
                        tone={statusTone(provider.effectiveStatus)}
                        label={statusLabel(provider.effectiveStatus)}
                      />
                    </div>
                    <CardDescription className="text-xs leading-relaxed">
                      {provider.description}
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="grid gap-3 pt-0 text-xs">
                    {provider.connection?.lastSyncedAt ? (
                      <p className="text-[var(--text-secondary)]">
                        Last sync:{" "}
                        <span className="font-mono">
                          {new Date(provider.connection.lastSyncedAt).toLocaleString()}
                        </span>{" "}
                        · {provider.connection.syncedItemCount} item(s)
                      </p>
                    ) : null}

                    {provider.connection?.lastError ? (
                      <p className="rounded bg-[var(--danger-soft)] px-2 py-1 text-[var(--danger-hover)]">
                        {provider.connection.lastError}
                      </p>
                    ) : null}

                    {!provider.configured ? (
                      <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5 text-[11px] text-[var(--text-secondary)]">
                        <p className="font-medium text-[var(--text-primary)]">Required setup:</p>
                        <p className="mt-1 break-words font-mono">
                          {provider.requiredEnvKeys.join(", ")}
                        </p>
                      </div>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-2">
                      {isConnected ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyId === provider.id}
                            onClick={() => handleSync(provider)}
                          >
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            Sync now
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={busyId === provider.id}
                            onClick={() => setDisconnectTarget(provider)}
                          >
                            <Unplug className="h-3.5 w-3.5" aria-hidden="true" />
                            Disconnect
                          </Button>
                        </>
                      ) : provider.configured ? (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyId === provider.id}
                          onClick={() => {
                            setConsentChecked(false);
                            setConsentProvider(provider);
                          }}
                        >
                          Connect account
                        </Button>
                      ) : (
                        <Badge variant="neutral">
                          {provider.implemented ? "Credentials needed" : "Adapter planned"}
                        </Badge>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      ))}

      {/* Scope Explanation & Consent Dialog */}
      <Dialog
        open={Boolean(consentProvider)}
        onOpenChange={(open) => {
          if (!open) setConsentProvider(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[var(--accent-solid)]" aria-hidden="true" />
              Connect {consentProvider?.name}
            </DialogTitle>
            <DialogDescription>
              Review the exact minimum scopes requested before redirecting to the provider.
            </DialogDescription>
          </DialogHeader>
          <ul className="grid gap-2 text-xs">
            {consentProvider?.scopes.map((s) => (
              <li
                key={s.scope}
                className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5"
              >
                <p className="break-all font-mono font-medium text-[var(--text-primary)]">
                  {s.scope}
                </p>
                <p className="mt-1 text-[var(--text-secondary)]">{s.explanation}</p>
              </li>
            ))}
          </ul>
          <div className="flex items-start gap-2 pt-1">
            <Checkbox
              id="oauth-consent"
              checked={consentChecked}
              onCheckedChange={(checked) => setConsentChecked(Boolean(checked))}
            />
            <Label htmlFor="oauth-consent" className="text-xs font-normal leading-relaxed">
              I understand NEXUS will store encrypted read-only OAuth tokens and that I can revoke
              and wipe them anytime.
            </Label>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setConsentProvider(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!consentChecked || Boolean(busyId)}
              onClick={handleConfirmConnect}
            >
              Continue to {consentProvider?.name}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(disconnectTarget)}
        onOpenChange={(open) => {
          if (!open) setDisconnectTarget(null);
        }}
        title={`Disconnect ${disconnectTarget?.name ?? "integration"}?`}
        description="NEXUS will attempt remote token revocation and immediately delete encrypted tokens and sync cursors locally."
        confirmLabel="Disconnect & wipe tokens"
        destructive
        onConfirm={handleDisconnect}
      />
    </div>
  );
}
