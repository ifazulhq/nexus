"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Download, ShieldCheck, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";

export interface ConsentItemDto {
  key: string;
  label: string;
  description: string;
  version: string;
  granted: boolean;
  recordedAt: string | null;
}

export interface AuditLogItemDto {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  result: string;
  requestId: string | null;
  createdAt: string;
}

export function PrivacyControlsPanel({
  email,
  initialConsents,
  initialAuditLogs,
}: {
  email: string;
  initialConsents: ConsentItemDto[];
  initialAuditLogs: AuditLogItemDto[];
}) {
  const router = useRouter();
  const [consents, setConsents] = React.useState(initialConsents);
  const [status, setStatus] = React.useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );
  const [confirmEmail, setConfirmEmail] = React.useState("");
  const [confirmPhrase, setConfirmPhrase] = React.useState("");
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);

  async function toggleConsent(key: string, granted: boolean) {
    setStatus(null);
    const res = await fetch("/api/privacy/consents", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key, granted }),
    });
    const json = await res.json();
    if (!res.ok) {
      setStatus({ kind: "error", text: json?.error?.message ?? "Unable to update consent." });
      return;
    }
    setConsents((prev) => prev.map((c) => (c.key === key ? (json.data as ConsentItemDto) : c)));
    setStatus({ kind: "success", text: `Updated consent for "${json.data.label}".` });
  }

  async function handleDeleteAccount() {
    setIsDeleting(true);
    setStatus(null);
    try {
      const res = await fetch("/api/privacy/delete-account", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirmEmail, confirmPhrase }),
      });
      const json = await res.json();
      if (!res.ok) {
        setStatus({
          kind: "error",
          text: json?.error?.message ?? "Unable to delete account.",
        });
        setDialogOpen(false);
        return;
      }
      setDialogOpen(false);
      router.push("/sign-in");
      router.refresh();
    } catch {
      setStatus({ kind: "error", text: "Network error while deleting account." });
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-6">
      {status ? (
        <div
          role={status.kind === "error" ? "alert" : "status"}
          className={`rounded-[var(--radius-md)] border px-4 py-2.5 text-sm ${
            status.kind === "error"
              ? "border-[#f6c4c4] bg-[var(--danger-soft)] text-[var(--danger-hover)]"
              : "border-[#b8efe2] bg-[var(--success-soft)] text-[var(--success-text)]"
          }`}
        >
          {status.text}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Full personal data export</CardTitle>
          <CardDescription>
            Download your profile, consents, workspaces, tasks, goals, habits, events, reminders,
            notes, document metadata, receipts, finance records, AI conversations, memories, usage
            records, and own redacted audit logs. Password hashes, tokens, and server paths are
            never exported.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Button asChild variant="secondary" size="sm">
            <a href="/api/privacy/export?format=json" download>
              <Download className="h-4 w-4" aria-hidden="true" />
              Download full JSON export
            </a>
          </Button>
          <Button asChild variant="secondary" size="sm">
            <a href="/api/privacy/export?format=csv" download>
              <Download className="h-4 w-4" aria-hidden="true" />
              Download summary CSV
            </a>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/onboarding">Review onboarding preferences</Link>
          </Button>
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
            Consent records
          </CardTitle>
          <CardDescription>
            Explicit, versioned privacy preferences recorded with UTC timestamps.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {consents.map((item) => (
            <div
              key={item.key}
              className="flex flex-wrap items-start justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  {item.label}{" "}
                  <Badge variant="neutral" className="ml-1 text-[10px]">
                    v{item.version}
                  </Badge>
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{item.description}</p>
                {item.recordedAt ? (
                  <p className="mt-1 font-mono text-[11px] text-[var(--text-tertiary)] tabular-nums">
                    Updated {item.recordedAt.slice(0, 16).replace("T", " ")} UTC
                  </p>
                ) : null}
              </div>
              <Switch
                aria-label={item.label}
                checked={item.granted}
                onCheckedChange={(checked) => toggleConsent(item.key, checked)}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>Your audit log (redacted)</CardTitle>
          <CardDescription>
            Shows security-sensitive and lifecycle actions performed by your account. Raw secrets,
            passwords, and private content bodies are never stored in audit records.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {initialAuditLogs.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No audit events recorded yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Time (UTC)</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Entity</TableHead>
                  <TableHead>Result</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {initialAuditLogs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="font-mono text-xs tabular-nums whitespace-nowrap">
                      {log.createdAt.slice(0, 16).replace("T", " ")}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{log.action}</TableCell>
                    <TableCell className="text-xs text-[var(--text-secondary)]">
                      {log.entityType}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          log.result === "SUCCESS"
                            ? "success"
                            : log.result === "DENIED"
                              ? "warning"
                              : "danger"
                        }
                      >
                        {log.result}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card className="border-[#f6c4c4]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-[var(--danger-hover)]">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            Delete account
          </CardTitle>
          <CardDescription>
            Permanently deletes your account, sessions, personal workspaces, tasks, goals, habits,
            events, reminders, notes, uploaded document files, receipts, finance records, AI
            conversations, memories, and vector embeddings. Remaining audit entries are anonymized.
            Deletion is blocked if you still own a shared workspace with other active members.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="del-email">Confirm account email ({email})</Label>
            <Input
              id="del-email"
              type="email"
              value={confirmEmail}
              onChange={(e) => setConfirmEmail(e.target.value)}
              placeholder={email}
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="del-phrase">Type DELETE to confirm</Label>
            <Input
              id="del-phrase"
              value={confirmPhrase}
              onChange={(e) => setConfirmPhrase(e.target.value)}
              placeholder="DELETE"
              className="mt-1 font-mono"
            />
          </div>
          <div className="sm:col-span-2">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={!confirmEmail.trim() || confirmPhrase.trim() !== "DELETE"}
              onClick={() => setDialogOpen(true)}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Permanently delete account
            </Button>
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="Delete your NEXUS account permanently?"
        description="This action cannot be undone. All personal records, uploaded files, and AI embeddings will be removed."
        confirmLabel="Yes, delete my account"
        destructive
        isConfirming={isDeleting}
        onConfirm={handleDeleteAccount}
      />
    </div>
  );
}
