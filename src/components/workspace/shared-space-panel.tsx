"use client";

import * as React from "react";
import { Activity, Radio, ShieldCheck, Trash2, UserMinus, UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StatusBadge } from "@/components/shared/status-badge";

interface MemberRow {
  id: string;
  role: "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";
  status: string;
  joinedAt: string;
  user: { id: string; name: string; email: string };
}

interface InvitationRow {
  id: string;
  email: string;
  role: "ADMIN" | "MEMBER" | "VIEWER";
  status: string;
  expiresAt: string;
}

interface ActivityRow {
  id: string;
  action: string;
  entityType: string;
  actorName: string;
  createdAt: string;
}

export function SharedSpacePanel({
  workspaceId,
  workspaceName,
  currentUserId,
  currentRole,
}: {
  workspaceId: string;
  workspaceName: string;
  currentUserId: string;
  currentRole: "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";
}) {
  const [members, setMembers] = React.useState<MemberRow[]>([]);
  const [invitations, setInvitations] = React.useState<InvitationRow[]>([]);
  const [activities, setActivities] = React.useState<ActivityRow[]>([]);
  const [streamState, setStreamState] = React.useState<"connecting" | "live" | "revoked">(
    "connecting",
  );
  const [inviteEmail, setInviteEmail] = React.useState("");
  const [inviteRole, setInviteRole] = React.useState<"ADMIN" | "MEMBER" | "VIEWER">("MEMBER");
  const [lastIssuedToken, setLastIssuedToken] = React.useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = React.useState<MemberRow | null>(null);
  const [transferTarget, setTransferTarget] = React.useState<MemberRow | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const canManageInvites = currentRole === "OWNER" || currentRole === "ADMIN";
  const isOwner = currentRole === "OWNER";

  const loadData = React.useCallback(async () => {
    const [mRes, aRes] = await Promise.all([
      fetch(`/api/workspaces/${workspaceId}/members`),
      fetch(`/api/workspaces/${workspaceId}/activity`),
    ]);
    if (mRes.ok) {
      const json = await mRes.json();
      setMembers((json.data?.items ?? json.data ?? []) as MemberRow[]);
    }
    if (aRes.ok) {
      const json = await aRes.json();
      setActivities((json.data?.items ?? []) as ActivityRow[]);
    }
    if (canManageInvites) {
      const iRes = await fetch(`/api/workspaces/${workspaceId}/invitations`);
      if (iRes.ok) {
        const json = await iRes.json();
        setInvitations((json.data?.items ?? []) as InvitationRow[]);
      }
    }
  }, [workspaceId, canManageInvites]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  // Real-time SSE activity feed scoped to this shared workspace
  React.useEffect(() => {
    const es = new EventSource(`/api/workspaces/${workspaceId}/stream`);
    es.addEventListener("connected", () => setStreamState("live"));
    es.addEventListener("activity", (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as { items?: ActivityRow[] };
        if (Array.isArray(parsed.items) && parsed.items.length > 0) {
          setActivities((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            const merged = [...parsed.items!.filter((i) => !seen.has(i.id)), ...prev];
            return merged.slice(0, 30);
          });
        }
      } catch {
        // Ignore malformed SSE frame
      }
    });
    es.addEventListener("revoked", () => {
      setStreamState("revoked");
      es.close();
    });
    return () => {
      es.close();
    };
  }, [workspaceId]);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteEmail.trim() || busy) return;
    setError(null);
    setStatusMsg(null);
    setLastIssuedToken(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/invitations`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole, expiresInDays: 7 }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Failed to create invitation.");
        return;
      }
      setInviteEmail("");
      setLastIssuedToken(json.data.inviteToken as string);
      setStatusMsg(
        "Invitation created. Share the one-time token below with the recipient (email delivery is optional/unconfigured locally).",
      );
      await loadData();
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke(invId: string) {
    setError(null);
    const res = await fetch(`/api/workspaces/${workspaceId}/invitations/${invId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setStatusMsg("Invitation revoked.");
      await loadData();
    }
  }

  async function handleRoleChange(memberId: string, role: "ADMIN" | "MEMBER" | "VIEWER") {
    setError(null);
    const res = await fetch(`/api/workspaces/${workspaceId}/members/${memberId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json?.error?.message ?? "Role update failed.");
      return;
    }
    setStatusMsg("Member role updated.");
    await loadData();
  }

  async function handleRemoveConfirm() {
    if (!removeTarget) return;
    setError(null);
    const res = await fetch(`/api/workspaces/${workspaceId}/members/${removeTarget.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setError(json?.error?.message ?? "Failed to remove member.");
      return;
    }
    setRemoveTarget(null);
    setStatusMsg("Member removed — access revoked immediately.");
    await loadData();
  }

  async function handleTransferConfirm() {
    if (!transferTarget) return;
    setError(null);
    const res = await fetch(`/api/workspaces/${workspaceId}/transfer-ownership`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ newOwnerUserId: transferTarget.user.id, confirm: true }),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setError(json?.error?.message ?? "Ownership transfer failed.");
      return;
    }
    setTransferTarget(null);
    setStatusMsg("Ownership transferred cleanly. Reloading roles…");
    await loadData();
  }

  return (
    <Card className="min-w-0">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
              Manage shared space: {workspaceName}
            </CardTitle>
            <CardDescription>
              Only records explicitly created inside this shared workspace are visible to members.
              Personal finance, private notes, documents, and AI history remain isolated.
            </CardDescription>
          </div>
          <StatusBadge
            tone={
              streamState === "live" ? "healthy" : streamState === "revoked" ? "error" : "warning"
            }
            label={
              streamState === "live"
                ? "Live feed"
                : streamState === "revoked"
                  ? "Access revoked"
                  : "Connecting"
            }
          />
        </div>
      </CardHeader>

      <CardContent className="grid min-w-0 gap-6">
        {error ? (
          <div
            role="alert"
            className="rounded-[var(--radius-md)] border border-[#f6c4c4] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger-hover)]"
          >
            {error}
          </div>
        ) : null}
        {statusMsg ? (
          <div
            role="status"
            className="rounded-[var(--radius-md)] border border-[#b8efe2] bg-[var(--success-soft)] px-3 py-2 text-xs text-[var(--success-text)]"
          >
            {statusMsg}
          </div>
        ) : null}

        {canManageInvites ? (
          <form
            onSubmit={handleInvite}
            className="grid gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5"
          >
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <UserPlus className="h-3.5 w-3.5 text-[var(--accent-solid)]" aria-hidden="true" />
              Invite member (expires in 7 days)
            </p>
            <div className="grid gap-2.5 sm:grid-cols-[1fr_140px_auto]">
              <div>
                <Label htmlFor={`inv-email-${workspaceId}`} className="sr-only">
                  Invitee email
                </Label>
                <Input
                  id={`inv-email-${workspaceId}`}
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="member@example.com"
                  className="h-9 text-sm"
                />
              </div>
              <select
                aria-label="Invitation role"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as typeof inviteRole)}
                className="flex h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm"
              >
                <option value="VIEWER">VIEWER</option>
                <option value="MEMBER">MEMBER</option>
                {isOwner ? <option value="ADMIN">ADMIN</option> : null}
              </select>
              <Button type="submit" size="sm" disabled={busy}>
                Send invite
              </Button>
            </div>
            {lastIssuedToken ? (
              <div className="rounded bg-[var(--surface)] p-2 text-[11px]">
                <span className="font-medium text-[var(--text-primary)]">
                  One-time invite token (stored hashed):{" "}
                </span>
                <code className="break-all font-mono text-[var(--accent-solid)]">
                  {lastIssuedToken}
                </code>
              </div>
            ) : null}
          </form>
        ) : null}

        <div className="grid min-w-0 gap-5 lg:grid-cols-2">
          {/* Members */}
          <div className="grid min-w-0 gap-2">
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
              Members ({members.length})
            </h3>
            <ul className="grid gap-2">
              {members.map((m) => (
                <li
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[var(--text-primary)]">
                      {m.user.name}
                      {m.user.id === currentUserId ? " (you)" : ""}
                    </p>
                    <p className="truncate text-[var(--text-tertiary)]">{m.user.email}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isOwner && m.role !== "OWNER" ? (
                      <select
                        aria-label={`Role for ${m.user.name}`}
                        value={m.role}
                        onChange={(e) =>
                          handleRoleChange(m.id, e.target.value as "ADMIN" | "MEMBER" | "VIEWER")
                        }
                        className="h-7 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-1.5 text-[11px]"
                      >
                        <option value="VIEWER">VIEWER</option>
                        <option value="MEMBER">MEMBER</option>
                        <option value="ADMIN">ADMIN</option>
                      </select>
                    ) : (
                      <Badge variant={m.role === "OWNER" ? "accent" : "neutral"}>{m.role}</Badge>
                    )}
                    {isOwner && m.role !== "OWNER" ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-[11px]"
                        onClick={() => setTransferTarget(m)}
                      >
                        Make owner
                      </Button>
                    ) : null}
                    {m.role !== "OWNER" &&
                    (m.user.id === currentUserId ||
                      isOwner ||
                      (currentRole === "ADMIN" && m.role !== "ADMIN")) ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${m.user.name}`}
                        onClick={() => setRemoveTarget(m)}
                      >
                        <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>

            {canManageInvites && invitations.length > 0 ? (
              <div className="mt-2 grid gap-1.5">
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                  Invitations ({invitations.length})
                </h3>
                {invitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="truncate font-medium">{inv.email}</span> ·{" "}
                      <span className="font-mono text-[10px]">{inv.role}</span> ·{" "}
                      <Badge variant="neutral">{inv.status}</Badge>
                    </div>
                    {inv.status === "PENDING" ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Revoke invite ${inv.email}`}
                        onClick={() => handleRevoke(inv.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          {/* Live shared activity feed */}
          <div className="grid min-w-0 gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <Activity className="h-3.5 w-3.5 text-[var(--accent-solid)]" aria-hidden="true" />
              Shared activity feed
              <Radio className="h-3 w-3 text-[var(--success)]" aria-hidden="true" />
            </h3>
            {activities.length === 0 ? (
              <p className="text-xs text-[var(--text-tertiary)]">No shared activity yet.</p>
            ) : (
              <ul className="grid max-h-[260px] gap-1.5 overflow-y-auto">
                {activities.map((a) => (
                  <li
                    key={a.id}
                    className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-2 text-xs"
                  >
                    <span className="font-medium text-[var(--text-primary)]">{a.actorName}</span>{" "}
                    <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                      {a.action}
                    </span>
                    <p className="text-[10px] text-[var(--text-tertiary)]">
                      {new Date(a.createdAt).toLocaleString()}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </CardContent>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null);
        }}
        title={`Remove ${removeTarget?.user.name ?? "member"}?`}
        description="Removing a member immediately revokes their access to this shared workspace and its live activity stream."
        confirmLabel="Remove & revoke access"
        destructive
        onConfirm={handleRemoveConfirm}
      />

      <ConfirmDialog
        open={Boolean(transferTarget)}
        onOpenChange={(open) => {
          if (!open) setTransferTarget(null);
        }}
        title={`Transfer ownership to ${transferTarget?.user.name ?? "member"}?`}
        description="They will become the Owner of this shared workspace and your role will change to Admin."
        confirmLabel="Transfer ownership"
        onConfirm={handleTransferConfirm}
      />
    </Card>
  );
}
