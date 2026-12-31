"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FilePlus2,
  History,
  Lightbulb,
  PenLine,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  ARTIFACT_CATEGORY_LABELS,
  type ArtifactCategoryValue,
  type ExportFormatValue,
} from "@/domains/create/schemas";

export interface ArtifactCitationDto {
  type: string;
  id: string;
  title: string;
  href: string;
}

export interface ArtifactDto {
  id: string;
  title: string;
  category: ArtifactCategoryValue;
  status: "DRAFT" | "REVIEWED" | "ARCHIVED";
  currentVersion: number;
  content: string;
  citations: ArtifactCitationDto[];
  reviewNote: string | null;
  plannerMode: string;
  updatedAt: string;
  versions: Array<{
    id: string;
    versionNumber: number;
    title: string;
    content: string;
    changeSummary: string | null;
    createdAt: string;
  }>;
  exportJobs: Array<{
    id: string;
    format: ExportFormatValue;
    status: "READY" | "FAILED" | "DOWNLOADED";
    fileName: string;
    sizeBytes: number;
    downloadConfirmedAt: string | null;
    createdAt: string;
  }>;
}

export interface ExportJobViewDto {
  id: string;
  artifactId: string;
  artifactTitle: string;
  format: ExportFormatValue;
  status: "READY" | "FAILED" | "DOWNLOADED";
  fileName: string;
  sizeBytes: number;
  downloadConfirmedAt: string | null;
  downloadUrl: string;
  createdAt: string;
}

export interface ProactiveInsightDto {
  id: string;
  severity: "URGENT" | "SUGGESTED";
  status: "ACTIVE" | "SNOOZED" | "DISMISSED" | "ACTED";
  title: string;
  summary: string;
  suggestedActionLabel: string | null;
  suggestedActionHref: string | null;
  sourceRefs: ArtifactCitationDto[];
  snoozedUntil: string | null;
}

const EXPORT_OPTIONS: ReadonlyArray<{ format: ExportFormatValue; label: string }> = [
  { format: "MARKDOWN", label: "Markdown (.md)" },
  { format: "HTML", label: "HTML (.html)" },
  { format: "CSV", label: "CSV (.csv)" },
  { format: "JSON_SLIDES", label: "Slides JSON" },
  { format: "PRINTABLE_PDF_HTML", label: "Printable PDF HTML" },
];

/**
 * XSS-safe pure React preview renderer (no dangerouslySetInnerHTML).
 */
function SafeDraftPreview({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  return (
    <div className="grid gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-sm text-[var(--text-primary)]">
      {lines.map((line, i) => {
        if (line.startsWith("# ")) {
          return (
            <h3 key={i} className="mt-2 text-lg font-semibold tracking-tight">
              {line.slice(2)}
            </h3>
          );
        }
        if (line.startsWith("## ")) {
          return (
            <h4 key={i} className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
              {line.slice(3)}
            </h4>
          );
        }
        if (line.startsWith("- ") || line.startsWith("* ")) {
          return (
            <p key={i} className="pl-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              • {line.slice(2)}
            </p>
          );
        }
        if (!line.trim()) {
          return <div key={i} className="h-1.5" />;
        }
        return (
          <p key={i} className="break-words text-xs leading-relaxed text-[var(--text-secondary)]">
            {line}
          </p>
        );
      })}
    </div>
  );
}

export function CreateStudioClient({
  workspaceId,
  aiConfigured,
  initialArtifacts,
  initialExports,
  initialInsights,
}: {
  workspaceId: string;
  aiConfigured: boolean;
  initialArtifacts: ArtifactDto[];
  initialExports: ExportJobViewDto[];
  initialInsights: ProactiveInsightDto[];
}) {
  const [artifacts, setArtifacts] = React.useState(initialArtifacts);
  const [exportsList, setExportsList] = React.useState(initialExports);
  const [insights, setInsights] = React.useState(initialInsights);
  const [activeId, setActiveId] = React.useState<string | null>(initialArtifacts[0]?.id ?? null);
  const [previewMode, setPreviewMode] = React.useState(false);

  // Create form state
  const [newTitle, setNewTitle] = React.useState("");
  const [newCategory, setNewCategory] = React.useState<ArtifactCategoryValue>("DOCUMENT_REPORT");
  const [newBrief, setNewBrief] = React.useState("");
  const [useAiDraft, setUseAiDraft] = React.useState(false);

  // Editor state
  const activeArtifact = React.useMemo(
    () => artifacts.find((a) => a.id === activeId) ?? artifacts[0] ?? null,
    [artifacts, activeId],
  );
  const [draftTitle, setDraftTitle] = React.useState(activeArtifact?.title ?? "");
  const [draftContent, setDraftContent] = React.useState(activeArtifact?.content ?? "");
  const [draftReviewNote, setDraftReviewNote] = React.useState(activeArtifact?.reviewNote ?? "");
  const [deleteTarget, setDeleteTarget] = React.useState<ArtifactDto | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    setDraftTitle(activeArtifact?.title ?? "");
    setDraftContent(activeArtifact?.content ?? "");
    setDraftReviewNote(activeArtifact?.reviewNote ?? "");
  }, [
    activeArtifact?.id,
    activeArtifact?.currentVersion,
    activeArtifact?.title,
    activeArtifact?.content,
    activeArtifact?.reviewNote,
  ]);

  function upsertArtifact(updated: ArtifactDto) {
    setArtifacts((prev) => {
      const idx = prev.findIndex((a) => a.id === updated.id);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
    setActiveId(updated.id);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || busy) return;
    setError(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/create/artifacts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          title: newTitle.trim(),
          category: newCategory,
          brief: newBrief.trim(),
          useAiDraft: aiConfigured && useAiDraft,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Unable to create draft.");
        return;
      }
      const created = json.data as ArtifactDto;
      upsertArtifact(created);
      setNewTitle("");
      setNewBrief("");
      setStatusMsg(`Draft "${created.title}" created (v${created.currentVersion}).`);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveDraft(markReviewed = false) {
    if (!activeArtifact || busy) return;
    setError(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/create/artifacts/${activeArtifact.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          title: draftTitle.trim(),
          content: draftContent,
          reviewNote: draftReviewNote.trim() || null,
          ...(markReviewed ? { status: "REVIEWED" } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Failed to save draft.");
        return;
      }
      const updated = json.data as ArtifactDto;
      upsertArtifact(updated);
      setStatusMsg(
        markReviewed
          ? `Marked reviewed at v${updated.currentVersion}.`
          : `Saved version v${updated.currentVersion}.`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreVersion(versionId: string) {
    if (!activeArtifact || busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(
        `/api/create/artifacts/${activeArtifact.id}/versions/${versionId}/restore`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ workspaceId }),
        },
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Restore failed.");
        return;
      }
      const updated = json.data as ArtifactDto;
      upsertArtifact(updated);
      setStatusMsg(`Restored content into v${updated.currentVersion}.`);
    } finally {
      setBusy(false);
    }
  }

  async function handleExport(format: ExportFormatValue) {
    if (!activeArtifact || busy) return;
    setError(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/create/artifacts/${activeArtifact.id}/export`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId, format }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Export failed.");
        return;
      }
      const job = json.data.exportJob as ExportJobViewDto;
      const downloadUrl = json.data.downloadUrl as string;
      setExportsList((prev) => [
        { ...job, artifactTitle: activeArtifact.title, downloadUrl },
        ...prev,
      ]);
      setStatusMsg(
        `Export "${job.fileName}" is READY in the Exports tab — download to confirm save to your device.`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    const res = await fetch(
      `/api/create/artifacts/${deleteTarget.id}?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: "DELETE" },
    );
    if (res.ok) {
      setArtifacts((prev) => prev.filter((a) => a.id !== deleteTarget.id));
      setExportsList((prev) => prev.filter((ex) => ex.artifactId !== deleteTarget.id));
      if (activeId === deleteTarget.id) setActiveId(null);
      setDeleteTarget(null);
      setStatusMsg("Artifact and associated stored exports deleted.");
    }
  }

  async function handleRefreshInsights() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/insights/refresh", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Unable to refresh insights.");
        return;
      }
      setInsights(json.data.items as ProactiveInsightDto[]);
      setStatusMsg("Proactive insights refreshed from authorized workspace data.");
    } finally {
      setBusy(false);
    }
  }

  async function handleInsightAction(id: string, action: "dismiss" | "snooze" | "act" | "restore") {
    const res = await fetch(`/api/insights/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId, action, snoozeHours: 24 }),
    });
    if (res.ok) {
      const json = await res.json();
      const updated = json.data as ProactiveInsightDto;
      setInsights((prev) =>
        action === "dismiss"
          ? prev.filter((i) => i.id !== id)
          : prev.map((i) => (i.id === id ? updated : i)),
      );
    }
  }

  const urgentInsights = insights.filter((i) => i.severity === "URGENT");
  const suggestedInsights = insights.filter((i) => i.severity === "SUGGESTED");

  return (
    <div className="grid min-w-0 gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Create Studio
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Draft across all 9 artifact categories with citations, version history, private signed
            exports, and proactive workspace insights.
          </p>
        </div>
        <StatusBadge
          tone={aiConfigured ? "healthy" : "neutral"}
          label={aiConfigured ? "AI drafting ready" : "Template mode (no AI key)"}
        />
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

      <Tabs defaultValue="studio">
        <TabsList>
          <TabsTrigger value="studio">Studio & Drafts ({artifacts.length})</TabsTrigger>
          <TabsTrigger value="exports">Exports ({exportsList.length})</TabsTrigger>
          <TabsTrigger value="insights">Proactive Insights ({insights.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="studio" className="grid min-w-0 gap-5">
          <Card className="min-w-0">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <FilePlus2 className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
                New artifact draft
              </CardTitle>
              <CardDescription>
                Every generated draft attaches authorized workspace source chips and requires your
                review before sharing or exporting.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreate} className="grid gap-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="art-title">Title</Label>
                    <Input
                      id="art-title"
                      required
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="e.g. Q1 Personal Review"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="art-category">Category</Label>
                    <select
                      id="art-category"
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value as ArtifactCategoryValue)}
                      className="mt-1 flex h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
                    >
                      {Object.entries(ARTIFACT_CATEGORY_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <Label htmlFor="art-brief">Brief / context notes</Label>
                  <Textarea
                    id="art-brief"
                    rows={2}
                    value={newBrief}
                    onChange={(e) => setNewBrief(e.target.value)}
                    placeholder="Key goals, audience, or topic keywords for workspace citations..."
                    className="mt-1"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="use-ai-draft"
                      disabled={!aiConfigured}
                      checked={aiConfigured && useAiDraft}
                      onCheckedChange={(checked) => setUseAiDraft(Boolean(checked))}
                    />
                    <Label htmlFor="use-ai-draft" className="text-xs font-normal">
                      {aiConfigured
                        ? "Draft initial text with configured AI provider"
                        : "AI drafting unavailable (add key in .env to enable)"}
                    </Label>
                  </div>
                  <Button type="submit" size="sm" disabled={busy || !newTitle.trim()}>
                    Create draft
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <div className="grid min-w-0 gap-4 lg:grid-cols-[260px_1fr]">
            <Card className="min-w-0 p-3">
              <p className="mb-2 px-1 text-xs font-semibold text-[var(--text-primary)]">
                Drafts ({artifacts.length})
              </p>
              {artifacts.length === 0 ? (
                <p className="px-2 py-6 text-center text-xs text-[var(--text-tertiary)]">
                  No drafts yet. Create one above.
                </p>
              ) : (
                <ul className="grid max-h-[500px] gap-1.5 overflow-y-auto">
                  {artifacts.map((a) => (
                    <li key={a.id}>
                      <button
                        type="button"
                        onClick={() => setActiveId(a.id)}
                        className={`w-full rounded-[var(--radius-md)] border p-2.5 text-left ${
                          activeArtifact?.id === a.id
                            ? "border-[var(--accent-solid)] bg-[var(--accent-soft)]"
                            : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)]"
                        }`}
                      >
                        <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                          {a.title}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Badge variant="neutral">v{a.currentVersion}</Badge>
                          <span className="text-[10px] text-[var(--text-tertiary)]">
                            {ARTIFACT_CATEGORY_LABELS[a.category]}
                          </span>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="min-w-0 p-4 sm:p-5">
              {!activeArtifact ? (
                <p className="py-10 text-center text-sm text-[var(--text-secondary)]">
                  Select or create a draft to edit, preview, restore versions, and export.
                </p>
              ) : (
                <div className="grid min-w-0 gap-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border)] pb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="accent">
                        {ARTIFACT_CATEGORY_LABELS[activeArtifact.category]}
                      </Badge>
                      <Badge variant="neutral">v{activeArtifact.currentVersion}</Badge>
                      <StatusBadge
                        tone={activeArtifact.status === "REVIEWED" ? "healthy" : "warning"}
                        label={activeArtifact.status}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setPreviewMode((p) => !p)}
                      >
                        {previewMode ? (
                          <>
                            <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            Preview
                          </>
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete artifact ${activeArtifact.title}`}
                        onClick={() => setDeleteTarget(activeArtifact)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="edit-art-title" className="text-xs">
                      Artifact title
                    </Label>
                    <Input
                      id="edit-art-title"
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      className="mt-1"
                    />
                  </div>

                  {previewMode ? (
                    <SafeDraftPreview content={draftContent} />
                  ) : (
                    <div>
                      <Label htmlFor="edit-art-content" className="text-xs">
                        Content (Markdown / CSV / slides)
                      </Label>
                      <Textarea
                        id="edit-art-content"
                        rows={10}
                        value={draftContent}
                        onChange={(e) => setDraftContent(e.target.value)}
                        className="mt-1 font-mono text-xs"
                      />
                    </div>
                  )}

                  {activeArtifact.citations.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-[var(--text-tertiary)]">Sources:</span>
                      {activeArtifact.citations.map((c) => (
                        <Link
                          key={`${c.type}-${c.id}`}
                          href={c.href}
                          className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-solid)]"
                        >
                          {c.type}: {c.title}
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleSaveDraft(false)}
                      >
                        Save new version
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleSaveDraft(true)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Mark reviewed
                      </Button>
                    </div>
                  </div>

                  <div className="grid gap-2 border-t border-[var(--border)] pt-3">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Export (stored privately; signed download URL)
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {EXPORT_OPTIONS.map((opt) => (
                        <Button
                          key={opt.format}
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => handleExport(opt.format)}
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          {opt.label}
                        </Button>
                      ))}
                    </div>
                  </div>

                  <details className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
                    <summary className="flex cursor-pointer items-center gap-1.5 text-xs font-medium">
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      Version history ({activeArtifact.versions.length})
                    </summary>
                    <ul className="mt-2 grid gap-1.5 text-xs">
                      {activeArtifact.versions.map((v) => (
                        <li
                          key={v.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded bg-[var(--surface)] px-2.5 py-1.5"
                        >
                          <span>
                            <strong>v{v.versionNumber}</strong> — {v.changeSummary ?? "Saved"}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => handleRestoreVersion(v.id)}
                          >
                            Restore
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </details>
                </div>
              )}
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="exports" className="grid min-w-0 gap-4">
          <Card className="min-w-0 max-w-full overflow-x-auto p-4">
            <p className="mb-3 text-xs text-[var(--text-secondary)]">
              NEXUS only marks an export{" "}
              <strong className="text-[var(--text-primary)]">DOWNLOADED</strong> after your browser
              actually retrieves the signed file bytes — never before.
            </p>
            {exportsList.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">No export jobs yet.</p>
            ) : (
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="border-b border-[var(--border)] text-[var(--text-tertiary)]">
                  <tr>
                    <th className="py-2 pr-3 font-medium">File</th>
                    <th className="py-2 pr-3 font-medium">Format</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Size</th>
                    <th className="py-2 pr-3 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {exportsList.map((ex) => (
                    <tr key={ex.id}>
                      <td className="py-2 pr-3 font-medium">{ex.fileName}</td>
                      <td className="py-2 pr-3 font-mono">{ex.format}</td>
                      <td className="py-2 pr-3">
                        <StatusBadge
                          tone={ex.status === "DOWNLOADED" ? "healthy" : "warning"}
                          label={ex.status}
                        />
                      </td>
                      <td className="py-2 pr-3 tabular-nums">{ex.sizeBytes} B</td>
                      <td className="py-2 pr-3">
                        <a
                          href={ex.downloadUrl}
                          className="inline-flex items-center gap-1 rounded border border-[var(--border-strong)] px-2 py-1 font-medium text-[var(--accent-solid)] hover:bg-[var(--accent-soft)]"
                        >
                          <Download className="h-3 w-3" aria-hidden="true" />
                          Download
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="insights" className="grid min-w-0 gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--text-secondary)]">
              Computed strictly from your authorized live records (tasks, schedule, reminders,
              approvals, finance, drafts).
            </p>
            <Button type="button" size="sm" disabled={busy} onClick={handleRefreshInsights}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Generate insights
            </Button>
          </div>

          {insights.length === 0 ? (
            <Card className="p-6 text-sm text-[var(--text-secondary)]">
              No active insights yet. Click <strong>Generate insights</strong> to scan authorized
              workspace signals.
            </Card>
          ) : (
            <div className="grid gap-4">
              {[
                { label: "Urgent", items: urgentInsights, tone: "error" as const },
                { label: "Suggested", items: suggestedInsights, tone: "neutral" as const },
              ].map((group) =>
                group.items.length > 0 ? (
                  <div key={group.label} className="grid gap-2.5">
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      {group.label} ({group.items.length})
                    </h2>
                    {group.items.map((ins) => (
                      <Card key={ins.id} className="min-w-0 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Lightbulb
                                className="h-4 w-4 text-[var(--ai-accent)]"
                                aria-hidden="true"
                              />
                              <StatusBadge tone={group.tone} label={ins.severity} />
                              <Badge variant="neutral">{ins.status}</Badge>
                            </div>
                            <h3 className="mt-1.5 text-sm font-semibold text-[var(--text-primary)]">
                              {ins.title}
                            </h3>
                            <p className="mt-1 text-xs text-[var(--text-secondary)]">
                              {ins.summary}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {ins.suggestedActionHref ? (
                              <Button asChild variant="secondary" size="sm">
                                <Link href={ins.suggestedActionHref}>
                                  {ins.suggestedActionLabel ?? "Open"}
                                </Link>
                              </Button>
                            ) : null}
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleInsightAction(ins.id, "snooze")}
                            >
                              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                              Snooze 24h
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleInsightAction(ins.id, "act")}
                            >
                              Done
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleInsightAction(ins.id, "dismiss")}
                            >
                              Dismiss
                            </Button>
                          </div>
                        </div>
                      </Card>
                    ))}
                  </div>
                ) : null,
              )}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete artifact?"
        description="This permanently removes the draft, all saved versions, and stored export files."
        confirmLabel="Delete artifact"
        destructive
        onConfirm={handleDelete}
      />
    </div>
  );
}
