"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, Download, Pencil, Plus, Receipt, Trash2 } from "lucide-react";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { COMMON_CURRENCIES, formatMoney } from "@/lib/money";
import { FinanceCsvPanel } from "./finance-csv-panel";
import { BudgetsPanel, SavingsAndAccountsPanel, SubscriptionsPanel } from "./finance-planning-tabs";
import type {
  FinanceCategoryDto,
  FinanceSummaryDto,
  ImportBatchDto,
  TransactionDto,
} from "./types";

const TODAY = () => new Date().toISOString().slice(0, 10);

export function FinanceClient({
  workspaceId,
  initialSummary,
  initialTransactions,
  initialCategories,
  initialImports,
}: {
  workspaceId: string;
  initialSummary: FinanceSummaryDto;
  initialTransactions: TransactionDto[];
  initialCategories: FinanceCategoryDto[];
  initialImports: ImportBatchDto[];
}) {
  const [summary, setSummary] = React.useState(initialSummary);
  const [transactions, setTransactions] = React.useState(initialTransactions);
  const [categories, setCategories] = React.useState(initialCategories);
  const [imports, setImports] = React.useState(initialImports);
  const [month, setMonth] = React.useState(initialSummary.month);
  const [search, setSearch] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<string | null>(null);
  const [isBusy, setIsBusy] = React.useState(false);

  // Transaction dialog state
  const [txDialogOpen, setTxDialogOpen] = React.useState(false);
  const [editingTx, setEditingTx] = React.useState<TransactionDto | null>(null);
  const [txType, setTxType] = React.useState<"INCOME" | "EXPENSE" | "TRANSFER">("EXPENSE");
  const [txAmount, setTxAmount] = React.useState("");
  const [txCurrency, setTxCurrency] = React.useState("USD");
  const [txDate, setTxDate] = React.useState(TODAY());
  const [txMerchant, setTxMerchant] = React.useState("");
  const [txDescription, setTxDescription] = React.useState("");
  const [txCategoryId, setTxCategoryId] = React.useState("");
  const [txAccountId, setTxAccountId] = React.useState("");
  const [deleteTxTarget, setDeleteTxTarget] = React.useState<TransactionDto | null>(null);

  async function refreshAll(nextMonth: string = month) {
    const qs = new URLSearchParams({ workspaceId, month: nextMonth });
    const txQs = new URLSearchParams({ workspaceId });
    if (search.trim()) txQs.set("q", search.trim());
    if (typeFilter) txQs.set("type", typeFilter);
    if (categoryFilter) txQs.set("categoryId", categoryFilter);

    const [sumRes, txRes, catRes, impRes] = await Promise.all([
      fetch(`/api/finance/summary?${qs.toString()}`),
      fetch(`/api/finance/transactions?${txQs.toString()}`),
      fetch(`/api/finance/categories?workspaceId=${encodeURIComponent(workspaceId)}`),
      fetch(`/api/finance/imports?workspaceId=${encodeURIComponent(workspaceId)}`),
    ]);

    if (sumRes.ok) {
      const json = await sumRes.json();
      setSummary(json.data as FinanceSummaryDto);
    }
    if (txRes.ok) {
      const json = await txRes.json();
      setTransactions(json.data as TransactionDto[]);
    }
    if (catRes.ok) {
      const json = await catRes.json();
      setCategories(json.data.items as FinanceCategoryDto[]);
    }
    if (impRes.ok) {
      const json = await impRes.json();
      setImports(json.data.items as ImportBatchDto[]);
    }
  }

  function openNewTx() {
    setEditingTx(null);
    setTxType("EXPENSE");
    setTxAmount("");
    setTxCurrency("USD");
    setTxDate(TODAY());
    setTxMerchant("");
    setTxDescription("");
    setTxCategoryId("");
    setTxAccountId("");
    setError(null);
    setTxDialogOpen(true);
  }

  function openEditTx(tx: TransactionDto) {
    setEditingTx(tx);
    setTxType(tx.type);
    setTxAmount(tx.amount);
    setTxCurrency(tx.currency);
    setTxDate(tx.occurredDate);
    setTxMerchant(tx.merchant ?? "");
    setTxDescription(tx.description ?? "");
    setTxCategoryId(tx.categoryId ?? "");
    setTxAccountId(tx.accountId ?? "");
    setError(null);
    setTxDialogOpen(true);
  }

  async function handleSaveTx(e: React.FormEvent) {
    e.preventDefault();
    setIsBusy(true);
    setError(null);
    setStatus(null);
    try {
      const payload = {
        workspaceId,
        type: txType,
        amount: txAmount,
        currency: txCurrency,
        occurredAt: txDate,
        merchant: txMerchant.trim() || null,
        description: txDescription.trim() || null,
        categoryId: txCategoryId || null,
        accountId: txAccountId || null,
      };
      const res = await fetch(
        editingTx ? `/api/finance/transactions/${editingTx.id}` : "/api/finance/transactions",
        {
          method: editingTx ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Unable to save transaction.");
        return;
      }
      setTxDialogOpen(false);
      setStatus(editingTx ? "Transaction updated." : "Transaction recorded.");
      await refreshAll();
    } catch {
      setError("Network error while saving transaction.");
    } finally {
      setIsBusy(false);
    }
  }

  async function confirmDeleteTx() {
    if (!deleteTxTarget) return;
    setIsBusy(true);
    try {
      const res = await fetch(
        `/api/finance/transactions/${deleteTxTarget.id}?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: "DELETE" },
      );
      if (res.ok) {
        setDeleteTxTarget(null);
        setStatus("Transaction deleted.");
        await refreshAll();
      }
    } finally {
      setIsBusy(false);
    }
  }

  const exportCsvUrl = `/api/finance/export?workspaceId=${encodeURIComponent(workspaceId)}&format=csv`;
  const exportJsonUrl = `/api/finance/export?workspaceId=${encodeURIComponent(workspaceId)}&format=json`;
  const filteredCategories = categories.filter((c) => c.type === txType);

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Finance
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Private-by-default decimal ledger, budgets, recurring bills, savings goals, and CSV
            import/export.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="month"
            aria-label="Summary month"
            value={month}
            onChange={(e) => {
              const next = e.target.value;
              setMonth(next);
              if (/^\d{4}-\d{2}$/.test(next)) void refreshAll(next);
            }}
            className="h-9 w-[160px]"
          />
          <Button asChild variant="secondary" size="sm">
            <Link href="/documents">
              <Receipt className="h-4 w-4" aria-hidden="true" />
              Receipts
            </Link>
          </Button>
          <Button type="button" size="sm" onClick={openNewTx}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add transaction
          </Button>
        </div>
      </div>

      {/* Honest ledger disclaimer */}
      <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
        <AlertTriangle
          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]"
          aria-hidden="true"
        />
        <p>{summary.balanceDisclaimer}</p>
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

      {summary.budgetAlerts.length > 0 ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-[#f5dfa9] bg-[var(--warning-soft)] px-4 py-2.5 text-sm text-[var(--warning-text)]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {summary.budgetAlerts.length} budget alert
            {summary.budgetAlerts.length === 1 ? "" : "s"}:{" "}
            {summary.budgetAlerts.map((b) => `${b.name} (${b.percentUsed}% used)`).join(", ")}.
          </span>
        </div>
      ) : null}

      {/* Monthly KPI cards grouped strictly by ISO 4217 currency (never summing mixed currencies) */}
      {summary.currencySummaries.length === 0 ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <Card className="p-4">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              Income ({summary.month})
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">—</p>
            <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">No entries yet this month</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              Expenses ({summary.month})
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">—</p>
            <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">No entries yet this month</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-[var(--text-secondary)]">Net recorded</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">—</p>
            <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
              Add a transaction or import CSV
            </p>
          </Card>
        </div>
      ) : (
        <div className="grid gap-4">
          {summary.currencySummaries.map((cur) => (
            <div key={cur.currency} className="grid gap-4 sm:grid-cols-3">
              <Card className="p-4">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Income · {cur.currency} ({summary.month})
                </p>
                <p className="mt-1 text-2xl font-semibold text-[var(--success-text)] tabular-nums">
                  {formatMoney(cur.income, cur.currency)}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Expenses · {cur.currency} ({summary.month})
                </p>
                <p className="mt-1 text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
                  {formatMoney(cur.expense, cur.currency)}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Net recorded · {cur.currency}
                </p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">
                  {formatMoney(cur.net, cur.currency)}
                </p>
              </Card>
            </div>
          ))}
        </div>
      )}

      <Tabs defaultValue="transactions">
        <TabsList className="flex-wrap">
          <TabsTrigger value="transactions">Transactions</TabsTrigger>
          <TabsTrigger value="budgets">Budgets ({summary.budgets.length})</TabsTrigger>
          <TabsTrigger value="subscriptions">
            Subscriptions ({summary.subscriptions.length})
          </TabsTrigger>
          <TabsTrigger value="savings">Savings & Accounts</TabsTrigger>
          <TabsTrigger value="import">Import CSV</TabsTrigger>
        </TabsList>

        <TabsContent value="transactions" className="mt-4 grid gap-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                aria-label="Search transactions"
                placeholder="Search merchant or description..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void refreshAll();
                }}
                className="h-9 min-w-[200px] flex-1"
              />
              <select
                aria-label="Filter by type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs"
              >
                <option value="">All types</option>
                <option value="INCOME">Income</option>
                <option value="EXPENSE">Expense</option>
                <option value="TRANSFER">Transfer</option>
              </select>
              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs"
              >
                <option value="">All categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <Button type="button" variant="secondary" size="sm" onClick={() => refreshAll()}>
                Apply filters
              </Button>
              <Button asChild variant="ghost" size="sm">
                <a href={exportCsvUrl} download="nexus-transactions.csv">
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  CSV
                </a>
              </Button>
              <Button asChild variant="ghost" size="sm">
                <a href={exportJsonUrl} download="nexus-transactions.json">
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  JSON
                </a>
              </Button>
            </div>
          </Card>

          {transactions.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No transactions recorded yet
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Record your first income, expense, or transfer, or import a CSV file.
              </p>
              <Button type="button" size="sm" className="mt-4" onClick={openNewTx}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add transaction
              </Button>
            </Card>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Merchant / Details</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transactions.map((tx) => (
                  <TableRow key={tx.id}>
                    <TableCell className="font-mono text-xs tabular-nums whitespace-nowrap">
                      {tx.occurredDate}
                    </TableCell>
                    <TableCell>
                      <p className="font-medium text-[var(--text-primary)]">
                        {tx.merchant || tx.description || "Untitled entry"}
                      </p>
                      {tx.merchant && tx.description ? (
                        <p className="text-xs text-[var(--text-secondary)]">{tx.description}</p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      {tx.categoryName ? (
                        <Badge variant="neutral">{tx.categoryName}</Badge>
                      ) : (
                        <span className="text-xs text-[var(--text-tertiary)]">Uncategorized</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          tx.type === "INCOME"
                            ? "success"
                            : tx.type === "TRANSFER"
                              ? "accent"
                              : "neutral"
                        }
                      >
                        {tx.type}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-[var(--text-secondary)]">
                      {tx.source}
                    </TableCell>
                    <TableCell className="text-right font-mono font-medium tabular-nums whitespace-nowrap">
                      {tx.type === "EXPENSE" ? "−" : tx.type === "INCOME" ? "+" : ""}
                      {formatMoney(tx.amount, tx.currency)}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Edit transaction ${tx.merchant ?? tx.id}`}
                        onClick={() => openEditTx(tx)}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete transaction ${tx.merchant ?? tx.id}`}
                        onClick={() => setDeleteTxTarget(tx)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          {summary.expenseByCategory.length > 0 ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Spending by category ({summary.month})</CardTitle>
                <CardDescription className="text-xs">
                  Computed directly from logged expenses in this month.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {summary.expenseByCategory.map((row) => (
                  <div
                    key={`${row.currency}-${row.categoryName}`}
                    className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-[var(--text-primary)]">
                      {row.categoryName}
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(row.amount, row.currency)}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>

        <TabsContent value="budgets" className="mt-4">
          <BudgetsPanel
            workspaceId={workspaceId}
            budgets={summary.budgets}
            categories={categories}
            onChanged={() => refreshAll()}
            onError={setError}
            onStatus={setStatus}
          />
        </TabsContent>

        <TabsContent value="subscriptions" className="mt-4">
          <SubscriptionsPanel
            workspaceId={workspaceId}
            subscriptions={summary.subscriptions}
            monthlyTotals={summary.monthlySubscriptionTotals}
            categories={categories}
            onChanged={() => refreshAll()}
            onError={setError}
            onStatus={setStatus}
          />
        </TabsContent>

        <TabsContent value="savings" className="mt-4">
          <SavingsAndAccountsPanel
            workspaceId={workspaceId}
            accounts={summary.accounts}
            savingsGoals={summary.savingsGoals}
            onChanged={() => refreshAll()}
            onError={setError}
            onStatus={setStatus}
          />
        </TabsContent>

        <TabsContent value="import" className="mt-4">
          <FinanceCsvPanel
            workspaceId={workspaceId}
            accounts={summary.accounts}
            imports={imports}
            onImported={() => refreshAll()}
            onError={setError}
            onStatus={setStatus}
          />
        </TabsContent>
      </Tabs>

      {/* Create / Edit Transaction Dialog */}
      <Dialog open={txDialogOpen} onOpenChange={setTxDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingTx ? "Edit transaction" : "Record transaction"}</DialogTitle>
            <DialogDescription>
              Amounts are stored as exact decimals with explicit ISO 4217 currency.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveTx} className="mt-2 grid gap-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor="tx-type">Type</Label>
                <select
                  id="tx-type"
                  value={txType}
                  onChange={(e) => setTxType(e.target.value as typeof txType)}
                  className="mt-1 flex h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
                >
                  <option value="EXPENSE">Expense</option>
                  <option value="INCOME">Income</option>
                  <option value="TRANSFER">Transfer</option>
                </select>
              </div>
              <div>
                <Label htmlFor="tx-amount">Amount</Label>
                <Input
                  id="tx-amount"
                  required
                  inputMode="decimal"
                  placeholder="42.50"
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  className="mt-1 font-mono tabular-nums"
                />
              </div>
              <div>
                <Label htmlFor="tx-currency">Currency</Label>
                <select
                  id="tx-currency"
                  value={txCurrency}
                  onChange={(e) => setTxCurrency(e.target.value)}
                  className="mt-1 flex h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
                >
                  {COMMON_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="tx-date">Date</Label>
                <Input
                  id="tx-date"
                  type="date"
                  required
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="tx-category">Category</Label>
                <select
                  id="tx-category"
                  value={txCategoryId}
                  onChange={(e) => setTxCategoryId(e.target.value)}
                  className="mt-1 flex h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
                >
                  <option value="">Uncategorized</option>
                  {filteredCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="tx-merchant">Merchant / payee</Label>
                <Input
                  id="tx-merchant"
                  value={txMerchant}
                  onChange={(e) => setTxMerchant(e.target.value)}
                  placeholder="Corner Market"
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="tx-account">Account (optional)</Label>
                <select
                  id="tx-account"
                  value={txAccountId}
                  onChange={(e) => setTxAccountId(e.target.value)}
                  className="mt-1 flex h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
                >
                  <option value="">Unassigned</option>
                  {summary.accounts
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
              <Label htmlFor="tx-desc">Description</Label>
              <Input
                id="tx-desc"
                value={txDescription}
                onChange={(e) => setTxDescription(e.target.value)}
                placeholder="Weekly groceries"
                className="mt-1"
              />
            </div>
            <div className="mt-2 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setTxDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" isLoading={isBusy}>
                {editingTx ? "Save changes" : "Save transaction"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTxTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTxTarget(null);
        }}
        title="Delete transaction?"
        description={
          deleteTxTarget
            ? `Permanently delete ${deleteTxTarget.merchant ?? "this entry"} (${formatMoney(deleteTxTarget.amount, deleteTxTarget.currency)})?`
            : ""
        }
        confirmLabel="Delete"
        destructive
        isConfirming={isBusy}
        onConfirm={confirmDeleteTx}
      />
    </div>
  );
}
