"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  Download,
  Eye,
  FileText,
  Receipt,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { COMMON_CURRENCIES, formatMoney } from "@/lib/money";

export interface DocumentItemDto {
  id: string;
  folderId: string | null;
  folderName: string | null;
  originalName: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  storageDriver: string;
  checksum: string;
  processingStatus: string;
  extractedTextStatus: string;
  extractedTextPreview: string | null;
  processingNote: string | null;
  isReceipt: boolean;
  malwareScanStatus: string;
  chunkCount: number;
  receiptCount: number;
  tags: Array<{ id: string; name: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptItemDto {
  id: string;
  documentId: string;
  documentName: string | null;
  documentMimeType: string | null;
  transactionId: string | null;
  provider: string;
  status: string;
  confidence: number | null;
  proposedType: "INCOME" | "EXPENSE" | "TRANSFER";
  proposedAmount: string | null;
  proposedCurrency: string;
  proposedMerchant: string | null;
  proposedOccurredDate: string | null;
  proposedDescription: string | null;
  proposedCategoryId: string | null;
  extractionNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

interface FolderOption {
  id: string;
  name: string;
}

interface FinanceCategoryOption {
  id: string;
  name: string;
  type: "INCOME" | "EXPENSE" | "TRANSFER";
}

interface AccountOption {
  id: string;
  name: string;
  currency: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function extractionTone(status: string): "healthy" | "warning" | "error" | "neutral" {
  switch (status) {
    case "EXTRACTED":
      return "healthy";
    case "PARTIAL":
    case "OCR_REQUIRED":
      return "warning";
    case "FAILED":
      return "error";
    default:
      return "neutral";
  }
}

export function DocumentsClient({
  workspaceId,
  storageDriver,
  ocrConfigured,
  initialDocuments,
  initialReceipts,
  folders,
  categories,
  accounts,
}: {
  workspaceId: string;
  storageDriver: "local" | "s3";
  ocrConfigured: boolean;
  initialDocuments: DocumentItemDto[];
  initialReceipts: ReceiptItemDto[];
  folders: FolderOption[];
  categories: FinanceCategoryOption[];
  accounts: AccountOption[];
}) {
  const [documents, setDocuments] = React.useState(initialDocuments);
  const [receipts, setReceipts] = React.useState(initialReceipts);
  const [search, setSearch] = React.useState("");
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [folderId, setFolderId] = React.useState("");
  const [tagsInput, setTagsInput] = React.useState("");
  const [isReceipt, setIsReceipt] = React.useState(false);
  const [isBusy, setIsBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<string | null>(null);

  // Detail drawer state
  const [inspectDoc, setInspectDoc] = React.useState<
    (DocumentItemDto & { extractedText?: string | null }) | null
  >(null);
  const [deleteTarget, setDeleteTarget] = React.useState<DocumentItemDto | null>(null);

  // Per-receipt review form state
  const [drafts, setDrafts] = React.useState<
    Record<
      string,
      {
        type: "INCOME" | "EXPENSE" | "TRANSFER";
        amount: string;
        currency: string;
        occurredAt: string;
        merchant: string;
        description: string;
        categoryId: string;
        accountId: string;
      }
    >
  >({});

  function getDraft(r: ReceiptItemDto) {
    return (
      drafts[r.id] ?? {
        type: r.proposedType,
        amount: r.proposedAmount ?? "",
        currency: r.proposedCurrency || "USD",
        occurredAt: r.proposedOccurredDate ?? new Date().toISOString().slice(0, 10),
        merchant: r.proposedMerchant ?? "",
        description: r.proposedDescription ?? "",
        categoryId: r.proposedCategoryId ?? "",
        accountId: "",
      }
    );
  }

  function updateDraft(
    id: string,
    patch: Partial<ReturnType<typeof getDraft>>,
    base: ReceiptItemDto,
  ) {
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? getDraft(base)), ...patch },
    }));
  }

  async function refreshAll() {
    const docParams = new URLSearchParams({ workspaceId });
    if (search.trim()) docParams.set("q", search.trim());
    const [dRes, rRes] = await Promise.all([
      fetch(`/api/documents?${docParams.toString()}`),
      fetch(`/api/receipts?workspaceId=${encodeURIComponent(workspaceId)}`),
    ]);
    if (dRes.ok) {
      const json = await dRes.json();
      setDocuments(json.data.items as DocumentItemDto[]);
    }
    if (rRes.ok) {
      const json = await rRes.json();
      setReceipts(json.data.items as ReceiptItemDto[]);
    }
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) {
      setError("Please select a file to upload.");
      return;
    }
    setIsBusy(true);
    setError(null);
    setStatus(null);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("workspaceId", workspaceId);
      if (folderId) formData.append("folderId", folderId);
      if (tagsInput.trim()) formData.append("tags", tagsInput.trim());
      formData.append("isReceipt", isReceipt ? "true" : "false");

      const res = await fetch("/api/documents/upload", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Upload failed.");
        return;
      }
      setSelectedFile(null);
      setTagsInput("");
      setIsReceipt(false);
      const fileEl = document.getElementById("doc-file-input") as HTMLInputElement | null;
      if (fileEl) fileEl.value = "";
      setStatus(
        isReceipt
          ? `Uploaded "${json.data.originalName}" and created a receipt review proposal.`
          : `Uploaded "${json.data.originalName}" securely.`,
      );
      await refreshAll();
    } catch {
      setError("Network error while uploading file.");
    } finally {
      setIsBusy(false);
    }
  }

  async function openInspect(doc: DocumentItemDto) {
    const res = await fetch(
      `/api/documents/${doc.id}?workspaceId=${encodeURIComponent(workspaceId)}`,
    );
    if (!res.ok) return;
    const json = await res.json();
    setInspectDoc(json.data as DocumentItemDto & { extractedText?: string | null });
  }

  async function handleSignedDownload(docId: string, disposition: "attachment" | "inline") {
    setError(null);
    const params = new URLSearchParams({ workspaceId, disposition });
    const res = await fetch(`/api/documents/${docId}/download-url?${params.toString()}`);
    const json = await res.json();
    if (!res.ok) {
      setError(json?.error?.message ?? "Unable to generate download link.");
      return;
    }
    window.open(json.data.url as string, "_blank", "noopener,noreferrer");
  }

  async function handleReprocess(docId: string) {
    setIsBusy(true);
    try {
      const res = await fetch(
        `/api/documents/${docId}/process?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: "POST" },
      );
      if (res.ok) {
        const json = await res.json();
        setInspectDoc(json.data);
        setStatus("Re-processed document text and search chunks.");
        await refreshAll();
      }
    } finally {
      setIsBusy(false);
    }
  }

  async function handleProposeReceiptFromDoc(docId: string) {
    setIsBusy(true);
    try {
      const res = await fetch(`/api/documents/${docId}/receipt/extract`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId }),
      });
      if (res.ok) {
        setStatus("Created receipt review proposal — open the Receipts tab to confirm.");
        await refreshAll();
      }
    } finally {
      setIsBusy(false);
    }
  }

  async function confirmDeleteDoc() {
    if (!deleteTarget) return;
    setIsBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/documents/${deleteTarget.id}?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const json = await res.json();
        setError(json?.error?.message ?? "Delete failed.");
        return;
      }
      if (inspectDoc?.id === deleteTarget.id) setInspectDoc(null);
      setStatus(`Deleted "${deleteTarget.originalName}" along with stored bytes and chunks.`);
      setDeleteTarget(null);
      await refreshAll();
    } finally {
      setIsBusy(false);
    }
  }

  async function handleConfirmReceipt(r: ReceiptItemDto) {
    const d = getDraft(r);
    if (!d.amount.trim()) {
      setError("Enter a positive amount before confirming this receipt.");
      return;
    }
    setIsBusy(true);
    setError(null);
    setStatus(null);
    try {
      const res = await fetch(`/api/receipts/${r.id}/confirm`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          type: d.type,
          amount: d.amount,
          currency: d.currency,
          occurredAt: d.occurredAt,
          merchant: d.merchant.trim() || null,
          description: d.description.trim() || null,
          categoryId: d.categoryId || null,
          accountId: d.accountId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Unable to confirm receipt.");
        return;
      }
      setStatus("Receipt confirmed and recorded as a Finance transaction.");
      await refreshAll();
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRejectReceipt(id: string) {
    setIsBusy(true);
    try {
      const res = await fetch(
        `/api/receipts/${id}/reject?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: "POST" },
      );
      if (res.ok) {
        setStatus("Receipt proposal dismissed.");
        await refreshAll();
      }
    } finally {
      setIsBusy(false);
    }
  }

  const proposedCount = receipts.filter((r) => r.status === "PROPOSED").length;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Documents & Receipts
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Private file storage (
            {storageDriver === "s3" ? "S3 object storage" : "local private folder outside public/"}
            ), magic-byte validation, short-lived signed downloads, text extraction, and reviewed
            receipt capture.
          </p>
        </div>
        <Button asChild variant="secondary" size="sm">
          <Link href="/knowledge">Open Notes</Link>
        </Button>
      </div>

      {/* Honest security status notice */}
      <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
        <ShieldAlert
          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]"
          aria-hidden="true"
        />
        <p>
          Allowed types: PDF, PNG, JPG, WEBP, DOCX, TXT, MD, CSV (max 10 MB; SVG & executables
          blocked). Antivirus scanning:{" "}
          <strong className="text-[var(--text-primary)]">Not configured</strong> in this
          environment.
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
      {status ? (
        <div
          role="status"
          className="rounded-[var(--radius-md)] border border-[#b8efe2] bg-[var(--success-soft)] px-4 py-2 text-sm text-[var(--success-text)]"
        >
          {status}
        </div>
      ) : null}

      <Tabs defaultValue="documents">
        <TabsList>
          <TabsTrigger value="documents">Documents ({documents.length})</TabsTrigger>
          <TabsTrigger value="receipts">Receipts ({proposedCount} pending)</TabsTrigger>
        </TabsList>

        <TabsContent value="documents" className="grid gap-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Upload className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
                Upload document
              </CardTitle>
              <CardDescription>
                Stored with a random opaque key and checksum. Downloads require a live session plus
                a 5-minute HMAC-signed token.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleUpload} className="grid gap-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <Label htmlFor="doc-file-input">File</Label>
                    <Input
                      id="doc-file-input"
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.txt,.md,.csv"
                      onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="doc-folder">Folder (optional)</Label>
                    <select
                      id="doc-folder"
                      value={folderId}
                      onChange={(e) => setFolderId(e.target.value)}
                      className="mt-1 flex h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
                    >
                      <option value="">Root / unfiled</option>
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="doc-tags">Tags (comma-separated)</Label>
                    <Input
                      id="doc-tags"
                      value={tagsInput}
                      onChange={(e) => setTagsInput(e.target.value)}
                      placeholder="tax, warranty, 2026"
                      className="mt-1"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Switch
                      id="doc-is-receipt"
                      checked={isReceipt}
                      onCheckedChange={setIsReceipt}
                    />
                    <Label htmlFor="doc-is-receipt" className="text-sm font-normal">
                      Flag as receipt for Finance review
                    </Label>
                  </div>
                  <Button type="submit" isLoading={isBusy}>
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    Upload securely
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <div className="flex gap-2">
            <Input
              aria-label="Search documents"
              placeholder="Search filenames or extracted text..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void refreshAll();
              }}
              className="h-9 max-w-md"
            />
            <Button type="button" variant="secondary" size="sm" onClick={() => refreshAll()}>
              Search
            </Button>
          </div>

          {documents.length === 0 ? (
            <Card className="p-8 text-center">
              <FileText
                className="mx-auto h-8 w-8 text-[var(--text-tertiary)]"
                aria-hidden="true"
              />
              <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
                No documents uploaded yet
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Upload PDFs, images, DOCX, or text files to extract searchable chunks and store them
                privately.
              </p>
            </Card>
          ) : (
            <div className="grid gap-3">
              {documents.map((doc) => (
                <Card key={doc.id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-semibold text-[var(--text-primary)]">
                          {doc.originalName}
                        </p>
                        <StatusBadge
                          tone={extractionTone(doc.extractedTextStatus)}
                          label={doc.extractedTextStatus.replace("_", " ")}
                        />
                        {doc.isReceipt ? <Badge variant="accent">Receipt</Badge> : null}
                      </div>
                      <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
                        {doc.mimeType} · {formatBytes(doc.sizeBytes)} · {doc.chunkCount} chunk(s) ·
                        SHA-256 {doc.checksum.slice(0, 10)}…
                      </p>
                      {doc.processingNote ? (
                        <p className="mt-1 text-xs text-[var(--text-tertiary)]">
                          {doc.processingNote}
                        </p>
                      ) : null}
                      {doc.tags.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {doc.tags.map((t) => (
                            <Badge key={t.id} variant="neutral">
                              {t.name}
                            </Badge>
                          ))}
                        </div>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => openInspect(doc)}
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Inspect
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => handleSignedDownload(doc.id, "attachment")}
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        Download
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete ${doc.originalName}`}
                        onClick={() => setDeleteTarget(doc)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="receipts" className="grid gap-4">
          <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]"
              aria-hidden="true"
            />
            <p>
              <strong className="text-[var(--text-primary)]">
                {ocrConfigured
                  ? "Manual review required."
                  : "OCR provider not configured — enter fields manually."}
              </strong>{" "}
              NEXUS never creates or mutates a Finance transaction from a receipt without your
              explicit confirmation below.
            </p>
          </div>

          {receipts.length === 0 ? (
            <Card className="p-8 text-center">
              <Receipt className="mx-auto h-8 w-8 text-[var(--text-tertiary)]" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
                No receipt proposals yet
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Upload a receipt image or PDF with &ldquo;Flag as receipt&rdquo; enabled to review
                and convert it into a transaction.
              </p>
            </Card>
          ) : (
            <div className="grid gap-4">
              {receipts.map((r) => {
                const draft = getDraft(r);
                const pending = r.status === "PROPOSED";
                return (
                  <Card key={r.id}>
                    <CardHeader className="pb-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <CardTitle className="text-base">
                          {r.documentName ?? "Receipt attachment"}
                        </CardTitle>
                        <StatusBadge
                          tone={
                            r.status === "CONFIRMED"
                              ? "healthy"
                              : r.status === "REJECTED"
                                ? "neutral"
                                : "warning"
                          }
                          label={r.status}
                        />
                      </div>
                      {r.extractionNote ? (
                        <CardDescription className="text-xs">{r.extractionNote}</CardDescription>
                      ) : null}
                    </CardHeader>
                    <CardContent>
                      {pending ? (
                        <div className="grid gap-3">
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <div>
                              <Label htmlFor={`rec-amt-${r.id}`}>Amount *</Label>
                              <Input
                                id={`rec-amt-${r.id}`}
                                inputMode="decimal"
                                placeholder="24.99"
                                value={draft.amount}
                                onChange={(e) => updateDraft(r.id, { amount: e.target.value }, r)}
                                className="mt-1 font-mono tabular-nums"
                              />
                            </div>
                            <div>
                              <Label htmlFor={`rec-cur-${r.id}`}>Currency</Label>
                              <select
                                id={`rec-cur-${r.id}`}
                                value={draft.currency}
                                onChange={(e) => updateDraft(r.id, { currency: e.target.value }, r)}
                                className="mt-1 flex h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
                              >
                                {COMMON_CURRENCIES.map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <Label htmlFor={`rec-date-${r.id}`}>Date</Label>
                              <Input
                                id={`rec-date-${r.id}`}
                                type="date"
                                value={draft.occurredAt}
                                onChange={(e) =>
                                  updateDraft(r.id, { occurredAt: e.target.value }, r)
                                }
                                className="mt-1"
                              />
                            </div>
                            <div>
                              <Label htmlFor={`rec-merch-${r.id}`}>Merchant</Label>
                              <Input
                                id={`rec-merch-${r.id}`}
                                value={draft.merchant}
                                onChange={(e) => updateDraft(r.id, { merchant: e.target.value }, r)}
                                placeholder="Store name"
                                className="mt-1"
                              />
                            </div>
                            <div>
                              <Label htmlFor={`rec-cat-${r.id}`}>Category</Label>
                              <select
                                id={`rec-cat-${r.id}`}
                                value={draft.categoryId}
                                onChange={(e) =>
                                  updateDraft(r.id, { categoryId: e.target.value }, r)
                                }
                                className="mt-1 flex h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
                              >
                                <option value="">Uncategorized</option>
                                {categories
                                  .filter((c) => c.type === draft.type)
                                  .map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.name}
                                    </option>
                                  ))}
                              </select>
                            </div>
                            <div>
                              <Label htmlFor={`rec-acc-${r.id}`}>Account</Label>
                              <select
                                id={`rec-acc-${r.id}`}
                                value={draft.accountId}
                                onChange={(e) =>
                                  updateDraft(r.id, { accountId: e.target.value }, r)
                                }
                                className="mt-1 flex h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
                              >
                                <option value="">Unassigned</option>
                                {accounts.map((a) => (
                                  <option key={a.id} value={a.id}>
                                    {a.name} ({a.currency})
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="sm:col-span-2">
                              <Label htmlFor={`rec-desc-${r.id}`}>Description</Label>
                              <Input
                                id={`rec-desc-${r.id}`}
                                value={draft.description}
                                onChange={(e) =>
                                  updateDraft(r.id, { description: e.target.value }, r)
                                }
                                placeholder="Receipt notes"
                                className="mt-1"
                              />
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRejectReceipt(r.id)}
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                              Dismiss
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              isLoading={isBusy}
                              onClick={() => handleConfirmReceipt(r)}
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              Confirm & create transaction
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                          <span>
                            {r.status === "CONFIRMED" && r.proposedAmount
                              ? `Recorded ${formatMoney(r.proposedAmount, r.proposedCurrency)}${r.proposedMerchant ? ` at ${r.proposedMerchant}` : ""}`
                              : "Proposal dismissed — no transaction created."}
                          </span>
                          {r.transactionId ? (
                            <Link
                              href="/finance"
                              className="font-medium text-[var(--accent-solid)] hover:underline"
                            >
                              View in Finance
                            </Link>
                          ) : null}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Inspect / Preview Drawer */}
      <Drawer
        open={Boolean(inspectDoc)}
        onOpenChange={(open) => {
          if (!open) setInspectDoc(null);
        }}
      >
        <DrawerContent>
          <DrawerTitle className="truncate text-lg font-semibold">
            {inspectDoc?.originalName ?? "Document"}
          </DrawerTitle>
          <DrawerDescription className="mt-1 text-xs text-[var(--text-secondary)]">
            {inspectDoc
              ? `${inspectDoc.mimeType} · ${formatBytes(inspectDoc.sizeBytes)} · ${inspectDoc.chunkCount} chunk(s)`
              : ""}
          </DrawerDescription>
          {inspectDoc ? (
            <div className="mt-4 grid flex-1 gap-4 overflow-y-auto pr-1">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => handleSignedDownload(inspectDoc.id, "inline")}
                >
                  Open signed preview
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  isLoading={isBusy}
                  onClick={() => handleReprocess(inspectDoc.id)}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Re-extract text
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  isLoading={isBusy}
                  onClick={() => handleProposeReceiptFromDoc(inspectDoc.id)}
                >
                  <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                  Create receipt proposal
                </Button>
              </div>
              <div>
                <p className="mb-1.5 text-xs font-medium text-[var(--text-secondary)]">
                  Extracted text ({inspectDoc.extractedTextStatus})
                </p>
                <div className="max-h-[420px] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 font-mono text-xs whitespace-pre-wrap text-[var(--text-primary)]">
                  {inspectDoc.extractedText ||
                    inspectDoc.processingNote ||
                    "No extracted text available for this file."}
                </div>
              </div>
            </div>
          ) : null}
        </DrawerContent>
      </Drawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete document permanently?"
        description={
          deleteTarget
            ? `Permanently delete "${deleteTarget.originalName}", its stored bytes, all ${deleteTarget.chunkCount} search chunk(s), and any linked receipt proposals?`
            : ""
        }
        confirmLabel="Delete document"
        destructive
        isConfirming={isBusy}
        onConfirm={confirmDeleteDoc}
      />
    </div>
  );
}
