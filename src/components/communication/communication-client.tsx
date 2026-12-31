"use client";

import * as React from "react";
import { Copy, Mail, Search, Send, Sparkles, UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";

interface DraftDto {
  id: string;
  provider: string;
  externalThreadId: string | null;
  externalMessageRef: string | null;
  toAddress: string;
  subject: string;
  body: string;
  summary: string | null;
  labels: string[];
  status: string;
  approvalHash: string | null;
  approvedAt: string | null;
  sentProviderMessageId: string | null;
  sentAt: string | null;
  sendError: string | null;
  createdAt: string;
  updatedAt: string;
}

interface FollowUpDto {
  id: string;
  draftId: string | null;
  title: string;
  contactLabel: string | null;
  provider: string;
  externalMessageRef: string | null;
  dueAt: string;
  timezone: string;
  completed: boolean;
  completedAt: string | null;
}

interface ContactDto {
  id: string;
  name: string;
  email: string;
  label: string | null;
  provider: string;
  notes: string | null;
}

interface CommunicationSnapshotDto {
  drafts: DraftDto[];
  followUps: FollowUpDto[];
  contacts: ContactDto[];
  providers: Array<{
    provider: string;
    accountEmail: string | null;
    status: string;
    sendCapable: boolean;
    readOnly: boolean;
  }>;
  policyNote: string;
}

interface SearchResultDto {
  connected: boolean;
  provider: string | null;
  accountEmail: string | null;
  sendCapable: boolean;
  items: Array<{
    provider: string;
    messageId: string;
    threadId: string;
    from: string;
    subject: string;
    date: string;
    snippet: string;
  }>;
  note: string;
}

interface SummaryDto {
  sourceRef: string | null;
  summary: string;
  lineCount: number;
  actionItems: string[];
  method: string;
}

function draftStatusTone(status: string): StatusTone {
  if (status === "SENT") return "healthy";
  if (status === "SEND_BLOCKED_SCOPE") return "error";
  if (status === "PENDING_APPROVAL") return "warning";
  return "neutral";
}

export function CommunicationClient({
  workspaceId,
  initialData,
}: {
  workspaceId: string;
  initialData: CommunicationSnapshotDto;
}) {
  const [data, setData] = React.useState<CommunicationSnapshotDto>(initialData);
  const [banner, setBanner] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = React.useState(false);

  // Search & summarize
  const [searchQuery, setSearchQuery] = React.useState("");
  const [searchResult, setSearchResult] = React.useState<SearchResultDto | null>(null);
  const [threadText, setThreadText] = React.useState("");
  const [threadRef, setThreadRef] = React.useState("");
  const [summary, setSummary] = React.useState<SummaryDto | null>(null);

  // Drafts
  const [draftProvider, setDraftProvider] = React.useState<"gmail" | "microsoft_mail" | "manual">(
    initialData.providers.some((p) => p.provider === "gmail") ? "gmail" : "manual",
  );
  const [draftTo, setDraftTo] = React.useState("");
  const [draftSubject, setDraftSubject] = React.useState("");
  const [draftBody, setDraftBody] = React.useState("");
  const [checkedDrafts, setCheckedDrafts] = React.useState<Record<string, boolean>>({});

  // Follow-ups & contacts
  const [followTitle, setFollowTitle] = React.useState("");
  const [followContact, setFollowContact] = React.useState("");
  const [followDue, setFollowDue] = React.useState("2027-02-01");
  const [contactName, setContactName] = React.useState("");
  const [contactEmail, setContactEmail] = React.useState("");
  const [contactLabel, setContactLabel] = React.useState("");

  async function readError(res: Response): Promise<string> {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    return body?.error?.message ?? `Request failed (${res.status}).`;
  }

  async function refresh() {
    const res = await fetch(`/api/communication?workspaceId=${encodeURIComponent(workspaceId)}`);
    if (res.ok) {
      const snap = ((await res.json()) as { data: CommunicationSnapshotDto }).data;
      setData(snap);
    }
  }

  async function handleSearchInbox(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/communication/search?workspaceId=${encodeURIComponent(workspaceId)}&q=${encodeURIComponent(searchQuery)}`,
      );
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      setSearchResult(((await res.json()) as { data: SearchResultDto }).data);
    } finally {
      setBusy(false);
    }
  }

  async function handleSummarize(e: React.FormEvent) {
    e.preventDefault();
    if (!threadText.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/communication/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          threadText: threadText.trim(),
          sourceRef: threadRef.trim() || null,
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      setSummary(((await res.json()) as { data: SummaryDto }).data);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateDraft(e: React.FormEvent) {
    e.preventDefault();
    if (!draftTo.trim() || !draftSubject.trim() || !draftBody.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/communication/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          provider: draftProvider,
          toAddress: draftTo.trim(),
          subject: draftSubject.trim(),
          body: draftBody.trim(),
          labels: [],
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setDraftTo("");
      setDraftSubject("");
      setDraftBody("");
      setBanner({ tone: "ok", text: "Draft saved with SHA-256 approval hash." });
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveSend(draft: DraftDto) {
    if (!draft.approvalHash) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/communication/drafts/${draft.id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          approvalHash: draft.approvalHash,
          confirmed: true,
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      const out = ((await res.json()) as { data: { sent: boolean; message: string } }).data;
      await refresh();
      setBanner({ tone: out.sent ? "ok" : "err", text: out.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyDraft(draft: DraftDto) {
    try {
      await navigator.clipboard.writeText(
        `To: ${draft.toAddress}\nSubject: ${draft.subject}\n\n${draft.body}`,
      );
      setBanner({ tone: "ok", text: "Draft copied to clipboard." });
    } catch {
      setBanner({ tone: "err", text: "Clipboard unavailable in this browser." });
    }
  }

  async function handleAddFollowUp(e: React.FormEvent) {
    e.preventDefault();
    if (!followTitle.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/communication/follow-ups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          title: followTitle.trim(),
          contactLabel: followContact.trim() || null,
          dueAt: followDue,
          timezone: "UTC",
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setFollowTitle("");
      setFollowContact("");
      setBanner({ tone: "ok", text: "Follow-up reminder added." });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleFollowUp(id: string, completed: boolean) {
    const res = await fetch(`/api/communication/follow-ups/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId, completed }),
    });
    if (!res.ok) {
      setBanner({ tone: "err", text: await readError(res) });
      return;
    }
    await refresh();
  }

  async function handleAddContact(e: React.FormEvent) {
    e.preventDefault();
    if (!contactName.trim() || !contactEmail.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/communication/contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          name: contactName.trim(),
          email: contactEmail.trim(),
          label: contactLabel.trim() || null,
        }),
      });
      if (!res.ok) {
        setBanner({ tone: "err", text: await readError(res) });
        return;
      }
      await refresh();
      setContactName("");
      setContactEmail("");
      setContactLabel("");
      setBanner({ tone: "ok", text: "Contact saved." });
    } finally {
      setBusy(false);
    }
  }

  const gmailStatus = data.providers.find((p) => p.provider === "gmail");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Communication
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Authorized metadata search, offline thread summaries, approval-gated reply drafts, and
            follow-ups.
          </p>
        </div>
        <StatusBadge
          tone={gmailStatus?.status === "HEALTHY" ? "healthy" : "neutral"}
          label={
            gmailStatus?.status === "HEALTHY"
              ? gmailStatus.sendCapable
                ? "Gmail connected"
                : "Gmail read-only scope"
              : "No mail provider connected"
          }
        />
      </div>

      <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        <strong className="text-[var(--text-primary)]">Approval gate:</strong> {data.policyNote}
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

      <Tabs defaultValue="drafts" className="space-y-5">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 sm:w-fit">
          <TabsTrigger value="drafts" className="gap-1.5">
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            Drafts & Approvals
          </TabsTrigger>
          <TabsTrigger value="inbox" className="gap-1.5">
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            Search & Summarize
          </TabsTrigger>
          <TabsTrigger value="followups" className="gap-1.5">
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Follow-ups & Contacts
          </TabsTrigger>
        </TabsList>

        {/* DRAFTS & APPROVALS */}
        <TabsContent value="drafts" className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Compose reply draft</CardTitle>
              <CardDescription>
                Drafts are hashed with SHA-256 over recipient, subject, body, and provider. Editing
                invalidates prior review.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateDraft} className="grid gap-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label htmlFor="draft-to">Recipient email</Label>
                    <Input
                      id="draft-to"
                      type="email"
                      value={draftTo}
                      onChange={(e) => setDraftTo(e.target.value)}
                      placeholder="team@example.com"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="draft-subject">Subject</Label>
                    <Input
                      id="draft-subject"
                      value={draftSubject}
                      onChange={(e) => setDraftSubject(e.target.value)}
                      placeholder="Re: Project update"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="draft-provider">Provider</Label>
                    <select
                      id="draft-provider"
                      value={draftProvider}
                      onChange={(e) =>
                        setDraftProvider(e.target.value as "gmail" | "microsoft_mail" | "manual")
                      }
                      className="h-9 w-full min-w-0 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm text-[var(--text-primary)]"
                    >
                      <option value="gmail">Gmail</option>
                      <option value="microsoft_mail">Microsoft Graph Mail</option>
                      <option value="manual">Manual draft</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="draft-body">Body</Label>
                  <textarea
                    id="draft-body"
                    rows={3}
                    value={draftBody}
                    onChange={(e) => setDraftBody(e.target.value)}
                    placeholder="Write your reply..."
                    required
                    className="w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] p-2.5 text-sm text-[var(--text-primary)]"
                  />
                </div>
                <Button type="submit" disabled={busy} className="w-fit">
                  Save draft
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="grid gap-4">
            {data.drafts.map((draft) => {
              const confirmed = Boolean(checkedDrafts[draft.id]);
              return (
                <Card key={draft.id} role="article" aria-label={draft.subject}>
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-base">{draft.subject}</CardTitle>
                        <CardDescription>
                          To: {draft.toAddress} · Provider: {draft.provider}
                        </CardDescription>
                      </div>
                      <StatusBadge tone={draftStatusTone(draft.status)} label={draft.status} />
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <p className="whitespace-pre-wrap rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-sm text-[var(--text-primary)]">
                      {draft.body}
                    </p>
                    {draft.approvalHash ? (
                      <p className="font-mono text-[11px] text-[var(--text-tertiary)]">
                        Approval SHA-256: {draft.approvalHash.slice(0, 16)}…
                      </p>
                    ) : null}
                    {draft.sendError ? (
                      <p className="rounded-[var(--radius-sm)] border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                        {draft.sendError}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-2">
                        <Checkbox
                          id={`confirm-${draft.id}`}
                          checked={confirmed}
                          onCheckedChange={(c) =>
                            setCheckedDrafts((prev) => ({ ...prev, [draft.id]: c === true }))
                          }
                        />
                        <label
                          htmlFor={`confirm-${draft.id}`}
                          className="text-xs text-[var(--text-secondary)]"
                        >
                          I reviewed recipient & content
                        </label>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy || !confirmed || draft.status === "SENT"}
                        onClick={() => handleApproveSend(draft)}
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        Approve & Send
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => handleCopyDraft(draft)}
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copy draft
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
            {data.drafts.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center text-sm text-[var(--text-secondary)]">
                  No reply drafts yet.
                </CardContent>
              </Card>
            ) : null}
          </div>
        </TabsContent>

        {/* INBOX SEARCH & SUMMARIZE */}
        <TabsContent value="inbox" className="grid gap-5 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Authorized message search</CardTitle>
              <CardDescription>
                Queries metadata headers only via your OAuth token — no inbox bodies copied.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <form onSubmit={handleSearchInbox} className="flex gap-2">
                <Input
                  aria-label="Search authorized mail"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="from:billing invoice"
                />
                <Button type="submit" size="sm" disabled={busy}>
                  Search
                </Button>
              </form>
              {searchResult ? (
                <div className="space-y-2">
                  <p className="text-xs text-[var(--text-secondary)]">{searchResult.note}</p>
                  <ul className="space-y-2">
                    {searchResult.items.map((item) => (
                      <li
                        key={item.messageId}
                        className="rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                      >
                        <p className="font-medium text-[var(--text-primary)]">{item.subject}</p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {item.from} · Ref {item.messageId}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5 text-base">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Thread summary & action items
              </CardTitle>
              <CardDescription>Deterministic offline extraction (no data hoarded).</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <form onSubmit={handleSummarize} className="grid gap-2">
                <Input
                  aria-label="Source message reference"
                  value={threadRef}
                  onChange={(e) => setThreadRef(e.target.value)}
                  placeholder="Message ref (optional)"
                />
                <textarea
                  aria-label="Thread text"
                  rows={4}
                  value={threadText}
                  onChange={(e) => setThreadText(e.target.value)}
                  placeholder="Paste thread lines to extract action items..."
                  required
                  className="w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] p-2.5 text-sm text-[var(--text-primary)]"
                />
                <Button type="submit" size="sm" disabled={busy} className="w-fit">
                  Summarize thread
                </Button>
              </form>
              {summary ? (
                <div className="space-y-2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-sm">
                  <p className="text-[var(--text-primary)]">{summary.summary}</p>
                  {summary.actionItems.length > 0 ? (
                    <ul className="list-disc pl-5 text-xs text-[var(--text-secondary)]">
                      {summary.actionItems.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent>

        {/* FOLLOW-UPS & CONTACTS */}
        <TabsContent value="followups" className="grid gap-5 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Follow-up reminders</CardTitle>
              <CardDescription>Track replies you owe with UTC/IANA dates.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddFollowUp} className="grid gap-2">
                <Input
                  aria-label="Follow-up title"
                  placeholder="Follow up with legal team"
                  value={followTitle}
                  onChange={(e) => setFollowTitle(e.target.value)}
                  required
                />
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    aria-label="Follow-up contact"
                    placeholder="Contact label (optional)"
                    value={followContact}
                    onChange={(e) => setFollowContact(e.target.value)}
                  />
                  <Input
                    aria-label="Follow-up due date"
                    type="date"
                    value={followDue}
                    onChange={(e) => setFollowDue(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" size="sm" disabled={busy} className="w-fit">
                  Add follow-up
                </Button>
              </form>
              <ul className="space-y-2">
                {data.followUps.map((f) => (
                  <li
                    key={f.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id={`fu-${f.id}`}
                        checked={f.completed}
                        onCheckedChange={(c) => handleToggleFollowUp(f.id, c === true)}
                      />
                      <label
                        htmlFor={`fu-${f.id}`}
                        className={f.completed ? "text-[var(--text-tertiary)] line-through" : ""}
                      >
                        {f.title}
                      </label>
                    </div>
                    <Badge variant="neutral">
                      {f.dueAt.slice(0, 10)} · {f.timezone}
                    </Badge>
                  </li>
                ))}
                {data.followUps.length === 0 ? (
                  <li className="text-xs text-[var(--text-secondary)]">No follow-ups yet.</li>
                ) : null}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Contacts & labels</CardTitle>
              <CardDescription>Private contact directory managed per user.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddContact} className="grid gap-2">
                <Input
                  aria-label="Contact name"
                  placeholder="Alex Rivera"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  required
                />
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    aria-label="Contact email"
                    type="email"
                    placeholder="alex@example.com"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    required
                  />
                  <Input
                    aria-label="Contact label"
                    placeholder="Label (e.g. Client)"
                    value={contactLabel}
                    onChange={(e) => setContactLabel(e.target.value)}
                  />
                </div>
                <Button type="submit" size="sm" disabled={busy} className="w-fit">
                  Save contact
                </Button>
              </form>
              <ul className="space-y-1.5">
                {data.contacts.map((c) => (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                  >
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">{c.name}</p>
                      <p className="text-xs text-[var(--text-secondary)]">{c.email}</p>
                    </div>
                    {c.label ? <Badge variant="neutral">{c.label}</Badge> : null}
                  </li>
                ))}
                {data.contacts.length === 0 ? (
                  <li className="text-xs text-[var(--text-secondary)]">No contacts yet.</li>
                ) : null}
              </ul>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
