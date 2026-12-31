"use client";

import * as React from "react";
import { Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SharedSpacePanel } from "./shared-space-panel";

export interface WorkspaceListItem {
  id: string;
  name: string;
  slug: string;
  type: "PERSONAL" | "SHARED";
  role: "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";
  memberCount: number;
}

export interface PendingInviteBannerItem {
  id: string;
  workspaceName: string;
  invitedByName: string;
  role: "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";
  expiresAt: string;
}

export function WorkspacesClient({
  currentUserId,
  initialWorkspaces,
  initialPendingInvitations = [],
}: {
  currentUserId: string;
  initialWorkspaces: WorkspaceListItem[];
  initialPendingInvitations?: PendingInviteBannerItem[];
}) {
  const [workspaces, setWorkspaces] = React.useState(initialWorkspaces);
  const [selectedSharedId, setSelectedSharedId] = React.useState<string | null>(
    initialWorkspaces.find((w) => w.type === "SHARED")?.id ?? null,
  );
  const [inviteTokenInput, setInviteTokenInput] = React.useState("");
  const [acceptMsg, setAcceptMsg] = React.useState<string | null>(null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newName, setNewName] = React.useState("");
  const [renameTarget, setRenameTarget] = React.useState<WorkspaceListItem | null>(null);
  const [renameValue, setRenameValue] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (newName.trim().length < 2) {
      setError("Workspace name must be at least 2 characters.");
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: newName.trim(), type: "SHARED" }),
      });
      const json = await response.json();
      if (!response.ok) {
        setError(json?.error?.message ?? "Unable to create workspace.");
        return;
      }
      setWorkspaces((prev) => [...prev, json.data as WorkspaceListItem]);
      setSelectedSharedId((json.data as WorkspaceListItem).id);
      setNewName("");
      setCreateOpen(false);
    } catch {
      setError("Network error while creating workspace.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRename(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!renameTarget) return;
    setError(null);
    if (renameValue.trim().length < 2) {
      setError("Workspace name must be at least 2 characters.");
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch(`/api/workspaces/${renameTarget.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: renameValue.trim() }),
      });
      const json = await response.json();
      if (!response.ok) {
        setError(json?.error?.message ?? "Unable to rename workspace.");
        return;
      }
      setWorkspaces((prev) =>
        prev.map((ws) => (ws.id === renameTarget.id ? { ...ws, name: json.data.name } : ws)),
      );
      setRenameTarget(null);
    } catch {
      setError("Network error while renaming workspace.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleAcceptToken(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setAcceptMsg(null);
    if (!inviteTokenInput.trim()) return;
    setIsSaving(true);
    try {
      const res = await fetch("/api/workspaces/invitations/accept", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: inviteTokenInput.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Unable to accept invitation.");
        return;
      }
      setInviteTokenInput("");
      setAcceptMsg(`Joined ${json.data.workspaceName} as ${json.data.role}. Refreshing…`);
      window.location.reload();
    } finally {
      setIsSaving(false);
    }
  }

  const selectedShared = workspaces.find((w) => w.id === selectedSharedId && w.type === "SHARED");

  return (
    <div className="grid min-w-0 gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Workspaces
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Personal workspaces remain strictly private. Invite members, manage roles, revoke access
            immediately, and follow shared workspace activity live.
          </p>
        </div>
        <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New shared workspace
        </Button>
      </div>

      {initialPendingInvitations.length > 0 ? (
        <div className="rounded-[var(--radius-md)] border border-[#ddd6fe] bg-[#f8f7ff] px-4 py-3 text-xs text-[var(--text-primary)]">
          You have {initialPendingInvitations.length} pending workspace invitation(s). Paste the
          invite token shared by the owner below to join.
        </div>
      ) : null}

      {acceptMsg ? (
        <div
          role="status"
          className="rounded-[var(--radius-md)] border border-[#b8efe2] bg-[var(--success-soft)] px-4 py-2 text-sm text-[var(--success-text)]"
        >
          {acceptMsg}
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

      <div className="grid gap-4 sm:grid-cols-2">
        {workspaces.map((ws) => {
          const canRename = ws.role === "OWNER" || ws.role === "ADMIN";
          return (
            <Card key={ws.id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle>{ws.name}</CardTitle>
                    <CardDescription className="mt-0.5 font-mono text-xs">
                      {ws.slug}
                    </CardDescription>
                  </div>
                  <Badge variant={ws.type === "PERSONAL" ? "accent" : "neutral"}>
                    {ws.type === "PERSONAL" ? "Personal" : "Shared"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <Users className="h-4 w-4" aria-hidden="true" />
                  <span className="tabular-nums">
                    {ws.memberCount} {ws.memberCount === 1 ? "member" : "members"} · {ws.role}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {ws.type === "SHARED" ? (
                    <Button
                      type="button"
                      variant={selectedSharedId === ws.id ? "primary" : "secondary"}
                      size="sm"
                      onClick={() => setSelectedSharedId(ws.id)}
                    >
                      Manage space
                    </Button>
                  ) : null}
                  {canRename ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setError(null);
                        setRenameTarget(ws);
                        setRenameValue(ws.name);
                      }}
                    >
                      Rename
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {selectedShared ? (
        <SharedSpacePanel
          key={selectedShared.id}
          workspaceId={selectedShared.id}
          workspaceName={selectedShared.name}
          currentUserId={currentUserId}
          currentRole={selectedShared.role}
        />
      ) : null}

      <Card className="min-w-0">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Accept a workspace invitation</CardTitle>
          <CardDescription className="text-xs">
            Invitations are bound strictly to your verified email address and expire after 7 days.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleAcceptToken} className="flex flex-wrap gap-2">
            <Input
              aria-label="Invitation token"
              value={inviteTokenInput}
              onChange={(e) => setInviteTokenInput(e.target.value)}
              placeholder="inv_..."
              className="max-w-sm flex-1 font-mono text-xs"
            />
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              disabled={isSaving || !inviteTokenInput.trim()}
            >
              Accept invite
            </Button>
          </form>
        </CardContent>
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create shared workspace</DialogTitle>
            <DialogDescription>
              Prepare a separate space for household, family, or team collaboration. Personal data
              is never moved automatically.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="ws-create-name">Workspace name</Label>
              <Input
                id="ws-create-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., Household"
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setCreateOpen(false)}
                disabled={isSaving}
              >
                Cancel
              </Button>
              <Button type="submit" isLoading={isSaving}>
                Create workspace
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(renameTarget)} onOpenChange={(open) => !open && setRenameTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename workspace</DialogTitle>
            <DialogDescription>Update the display name for this workspace.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRename} className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="ws-rename-name">Workspace name</Label>
              <Input
                id="ws-rename-name"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setRenameTarget(null)}
                disabled={isSaving}
              >
                Cancel
              </Button>
              <Button type="submit" isLoading={isSaving}>
                Save name
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
