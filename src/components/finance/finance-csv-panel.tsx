"use client";

import * as React from "react";
import { FileUp, RotateCcw } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { COMMON_CURRENCIES, formatMoney } from "@/lib/money";
import type { FinancialAccountDto, ImportBatchDto } from "./types";

interface PreviewRow {
  rowNumber: number;
  occurredDate: string;
  type: "INCOME" | "EXPENSE" | "TRANSFER";
  amount: string;
  currency: string;
  merchant: string | null;
  description: string | null;
  categoryName: string | null;
  isDuplicate: boolean;
  duplicateReason: string | null;
  error: string | null;
}

interface PreviewResponse {
  headers: string[];
  suggestedMapping: Record<string, string | undefined>;
  activeMapping: Record<string, string | undefined> | null;
  truncated: boolean;
  totalRows: number;
  validCount: number;
  duplicateCount: number;
  errorCount: number;
  rows: PreviewRow[];
}

export function FinanceCsvPanel({
  workspaceId,
  accounts,
  imports,
  onImported,
  onError,
  onStatus,
}: {
  workspaceId: string;
  accounts: FinancialAccountDto[];
  imports: ImportBatchDto[];
  onImported: () => Promise<void>;
  onError: (msg: string | null) => void;
  onStatus: (msg: string | null) => void;
}) {
  const [fileName, setFileName] = React.useState("transactions.csv");
  const [csvText, setCsvText] = React.useState("");
  const [defaultCurrency, setDefaultCurrency] = React.useState("USD");
  const [accountId, setAccountId] = React.useState("");
  const [skipDuplicates, setSkipDuplicates] = React.useState(true);
  const [mapping, setMapping] = React.useState({
    date: "",
    amount: "",
    type: "",
    currency: "",
    merchant: "",
    description: "",
    category: "",
  });
  const [preview, setPreview] = React.useState<PreviewResponse | null>(null);
  const [isBusy, setIsBusy] = React.useState(false);
  const [rollbackTarget, setRollbackTarget] = React.useState<ImportBatchDto | null>(null);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2_000_000) {
      onError("CSV file exceeds the 2 MB limit.");
      return;
    }
    setFileName(file.name);
    const text = await file.text();
    setCsvText(text);
    setPreview(null);
    onError(null);
  }

  async function runPreview(customMapping?: typeof mapping) {
    if (!csvText.trim()) {
      onError("Upload or paste CSV content before previewing.");
      return;
    }
    setIsBusy(true);
    onError(null);
    onStatus(null);
    try {
      const active = customMapping ?? mapping;
      const hasMapping = active.date && active.amount;
      const res = await fetch("/api/finance/import/preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          fileName,
          csvText,
          defaultCurrency,
          accountId: accountId || null,
          mapping: hasMapping
            ? {
                date: active.date,
                amount: active.amount,
                type: active.type || undefined,
                currency: active.currency || undefined,
                merchant: active.merchant || undefined,
                description: active.description || undefined,
                category: active.category || undefined,
              }
            : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onError(json?.error?.message ?? "Unable to preview CSV.");
        return;
      }
      const data = json.data as PreviewResponse;
      setPreview(data);
      const sourceMap = data.activeMapping ?? data.suggestedMapping;
      setMapping({
        date: sourceMap.date ?? "",
        amount: sourceMap.amount ?? "",
        type: sourceMap.type ?? "",
        currency: sourceMap.currency ?? "",
        merchant: sourceMap.merchant ?? "",
        description: sourceMap.description ?? "",
        category: sourceMap.category ?? "",
      });
    } catch {
      onError("Network error while previewing CSV.");
    } finally {
      setIsBusy(false);
    }
  }

  async function handleCommit() {
    if (!mapping.date || !mapping.amount) {
      onError("Map both Date and Amount columns before importing.");
      return;
    }
    setIsBusy(true);
    onError(null);
    onStatus(null);
    try {
      const res = await fetch("/api/finance/import/commit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          fileName,
          csvText,
          defaultCurrency,
          accountId: accountId || null,
          skipDuplicates,
          mapping: {
            date: mapping.date,
            amount: mapping.amount,
            type: mapping.type || undefined,
            currency: mapping.currency || undefined,
            merchant: mapping.merchant || undefined,
            description: mapping.description || undefined,
            category: mapping.category || undefined,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onError(json?.error?.message ?? "Unable to import CSV.");
        return;
      }
      onStatus(
        `Imported ${json.data.importedCount} transaction(s); skipped ${json.data.skippedCount}.`,
      );
      setPreview(null);
      setCsvText("");
      await onImported();
    } catch {
      onError("Network error while importing CSV.");
    } finally {
      setIsBusy(false);
    }
  }

  async function confirmRollback() {
    if (!rollbackTarget) return;
    setIsBusy(true);
    onError(null);
    onStatus(null);
    try {
      const params = new URLSearchParams({ workspaceId });
      const res = await fetch(`/api/finance/import/${rollbackTarget.id}?${params.toString()}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        onError(json?.error?.message ?? "Unable to roll back import batch.");
        return;
      }
      onStatus(
        `Rolled back "${rollbackTarget.fileName}" (${json.data.deletedTransactions} transaction(s) removed).`,
      );
      setRollbackTarget(null);
      await onImported();
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="grid gap-5">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileUp className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
            Import transactions from CSV
          </CardTitle>
          <CardDescription>
            Preview every row and catch duplicates before committing. Imports run transactionally
            and can be rolled back below.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="csv-file">CSV file (max 2 MB)</Label>
              <Input
                id="csv-file"
                type="file"
                accept=".csv,text/csv"
                className="mt-1"
                onChange={handleFileSelect}
              />
            </div>
            <div>
              <Label htmlFor="csv-currency">Default currency</Label>
              <select
                id="csv-currency"
                value={defaultCurrency}
                onChange={(e) => setDefaultCurrency(e.target.value)}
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
              <Label htmlFor="csv-account">Target account (optional)</Label>
              <select
                id="csv-account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="mt-1 flex h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
              >
                <option value="">Unassigned</option>
                {accounts
                  .filter((a) => !a.isArchived)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.currency})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div>
            <Label htmlFor="csv-text">Or paste CSV rows</Label>
            <Textarea
              id="csv-text"
              rows={5}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                setPreview(null);
              }}
              placeholder="date,amount,type,merchant,category,description"
              className="mt-1 font-mono text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Switch
                id="skip-dupes"
                checked={skipDuplicates}
                onCheckedChange={setSkipDuplicates}
              />
              <Label htmlFor="skip-dupes" className="text-sm font-normal">
                Skip duplicate rows automatically
              </Label>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                isLoading={isBusy}
                onClick={() => runPreview()}
              >
                Preview CSV
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!preview || !mapping.date || !mapping.amount}
                isLoading={isBusy}
                onClick={handleCommit}
              >
                Commit import
              </Button>
            </div>
          </div>

          {preview ? (
            <div className="grid gap-4 border-t border-[var(--border)] pt-4">
              <div className="grid gap-3 sm:grid-cols-4">
                {(
                  [
                    ["date", "Date column *"],
                    ["amount", "Amount column *"],
                    ["type", "Type column"],
                    ["currency", "Currency column"],
                    ["merchant", "Merchant column"],
                    ["description", "Description column"],
                    ["category", "Category column"],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key}>
                    <Label htmlFor={`map-${key}`} className="text-xs">
                      {label}
                    </Label>
                    <select
                      id={`map-${key}`}
                      value={mapping[key]}
                      onChange={(e) => {
                        const next = { ...mapping, [key]: e.target.value };
                        setMapping(next);
                      }}
                      className="mt-1 flex h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs"
                    >
                      <option value="">Not mapped</option>
                      {preview.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
                <div className="flex items-end">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => runPreview(mapping)}
                  >
                    Re-preview
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <Badge variant="neutral">{preview.totalRows} total</Badge>
                <Badge variant="success">{preview.validCount} ready</Badge>
                <Badge variant="warning">{preview.duplicateCount} duplicates</Badge>
                <Badge variant="danger">{preview.errorCount} invalid</Badge>
                {preview.truncated ? (
                  <Badge variant="warning">Preview capped at 2,000 rows</Badge>
                ) : null}
              </div>

              {preview.rows.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Row</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead>Merchant</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.rows.slice(0, 50).map((row) => (
                      <TableRow key={row.rowNumber}>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {row.rowNumber}
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {row.occurredDate}
                        </TableCell>
                        <TableCell>{row.type}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {row.error ? "—" : formatMoney(row.amount, row.currency)}
                        </TableCell>
                        <TableCell className="max-w-[200px] truncate">
                          {row.merchant ?? row.description ?? "—"}
                        </TableCell>
                        <TableCell>
                          {row.error ? (
                            <Badge variant="danger">{row.error}</Badge>
                          ) : row.isDuplicate ? (
                            <Badge variant="warning">{row.duplicateReason ?? "Duplicate"}</Badge>
                          ) : (
                            <Badge variant="success">Ready</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Import history</CardTitle>
          <CardDescription>
            Rolling back a batch removes every transaction imported in that batch atomically.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {imports.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No CSV imports yet.</p>
          ) : (
            <div className="grid gap-2">
              {imports.map((batch) => (
                <div
                  key={batch.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">{batch.fileName}</p>
                    <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                      {batch.importedCount} imported · {batch.skippedCount} skipped ·{" "}
                      {batch.createdAt.slice(0, 10)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setRollbackTarget(batch)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Rollback
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(rollbackTarget)}
        onOpenChange={(open) => {
          if (!open) setRollbackTarget(null);
        }}
        title="Roll back CSV import?"
        description={
          rollbackTarget
            ? `This deletes all ${rollbackTarget.importedCount} transaction(s) imported from "${rollbackTarget.fileName}".`
            : ""
        }
        confirmLabel="Roll back batch"
        destructive
        isConfirming={isBusy}
        onConfirm={confirmRollback}
      />
    </div>
  );
}
