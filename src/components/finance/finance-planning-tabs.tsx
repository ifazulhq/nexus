"use client";

import * as React from "react";
import { AlertTriangle, ExternalLink, PiggyBank, Plus, Repeat, Trash2, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { COMMON_CURRENCIES, formatMoney } from "@/lib/money";
import type {
  BudgetDto,
  FinanceCategoryDto,
  FinancialAccountDto,
  SavingsGoalDto,
  SubscriptionDto,
} from "./types";

const TODAY = () => new Date().toISOString().slice(0, 10);

export function BudgetsPanel({
  workspaceId,
  budgets,
  categories,
  onChanged,
  onError,
  onStatus,
}: {
  workspaceId: string;
  budgets: BudgetDto[];
  categories: FinanceCategoryDto[];
  onChanged: () => Promise<void>;
  onError: (msg: string | null) => void;
  onStatus: (msg: string | null) => void;
}) {
  const [name, setName] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [currency, setCurrency] = React.useState("USD");
  const [period, setPeriod] = React.useState<"WEEKLY" | "MONTHLY" | "YEARLY" | "CUSTOM">("MONTHLY");
  const [categoryId, setCategoryId] = React.useState("");
  const [startDate, setStartDate] = React.useState(TODAY());
  const [endDate, setEndDate] = React.useState("");
  const [threshold, setThreshold] = React.useState("80");
  const [isBusy, setIsBusy] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<BudgetDto | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setIsBusy(true);
    onError(null);
    onStatus(null);
    try {
      const res = await fetch("/api/finance/budgets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          name,
          amount,
          currency,
          period,
          categoryId: categoryId || null,
          startDate,
          endDate: period === "CUSTOM" ? endDate : null,
          alertThreshold: Number(threshold) || 80,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onError(json?.error?.message ?? "Unable to create budget.");
        return;
      }
      setName("");
      setAmount("");
      onStatus("Budget saved.");
      await onChanged();
    } finally {
      setIsBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setIsBusy(true);
    try {
      const res = await fetch(
        `/api/finance/budgets/${deleteTarget.id}?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: "DELETE" },
      );
      if (res.ok) {
        setDeleteTarget(null);
        onStatus("Budget deleted.");
        await onChanged();
      }
    } finally {
      setIsBusy(false);
    }
  }

  const expenseCategories = categories.filter((c) => c.type === "EXPENSE");

  return (
    <div className="grid gap-5">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Create budget</CardTitle>
          <CardDescription>
            Track overall or category limits with automatic previous-period comparison.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Label htmlFor="budget-name">Budget name</Label>
              <Input
                id="budget-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Groceries limit"
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="budget-amount">Limit amount</Label>
              <Input
                id="budget-amount"
                required
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="500.00"
                className="mt-1 font-mono tabular-nums"
              />
            </div>
            <div>
              <Label htmlFor="budget-currency">Currency</Label>
              <select
                id="budget-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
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
              <Label htmlFor="budget-period">Period</Label>
              <select
                id="budget-period"
                value={period}
                onChange={(e) => setPeriod(e.target.value as typeof period)}
                className="mt-1 flex h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
              >
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
                <option value="YEARLY">Yearly</option>
                <option value="CUSTOM">Custom range</option>
              </select>
            </div>
            <div>
              <Label htmlFor="budget-category">Category</Label>
              <select
                id="budget-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="mt-1 flex h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
              >
                <option value="">All expenses</option>
                {expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="budget-threshold">Alert threshold (%)</Label>
              <Input
                id="budget-threshold"
                type="number"
                min={1}
                max={100}
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                className="mt-1 font-mono tabular-nums"
              />
            </div>
            <div>
              <Label htmlFor="budget-start">Start date</Label>
              <Input
                id="budget-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1"
              />
            </div>
            {period === "CUSTOM" ? (
              <div>
                <Label htmlFor="budget-end">End date</Label>
                <Input
                  id="budget-end"
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="mt-1"
                />
              </div>
            ) : null}
            <div className="flex items-end">
              <Button type="submit" isLoading={isBusy}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Save budget
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {budgets.length === 0 ? (
        <Card className="p-6 text-sm text-[var(--text-secondary)]">
          No budgets configured yet. Create an overall or category budget above.
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {budgets.map((b) => {
            const barWidth = Math.min(100, b.percentUsed);
            const barColor =
              b.status === "EXCEEDED"
                ? "bg-[var(--danger)]"
                : b.status === "WARNING"
                  ? "bg-[var(--warning)]"
                  : "bg-[var(--accent-solid)]";
            return (
              <Card key={b.id}>
                <CardHeader className="flex-row items-start justify-between gap-2 pb-3">
                  <div>
                    <CardTitle className="text-base">{b.name}</CardTitle>
                    <CardDescription className="text-xs">
                      {b.categoryName} · {b.period} · {b.windowStart} to {b.windowEnd}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge
                      tone={
                        b.status === "EXCEEDED"
                          ? "error"
                          : b.status === "WARNING"
                            ? "warning"
                            : "healthy"
                      }
                      label={
                        b.status === "EXCEEDED"
                          ? "Exceeded"
                          : b.status === "WARNING"
                            ? "Near limit"
                            : "On track"
                      }
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Delete budget ${b.name}`}
                      onClick={() => setDeleteTarget(b)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="grid gap-2.5 text-sm">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold tabular-nums">
                      {formatMoney(b.spent, b.currency)}{" "}
                      <span className="font-normal text-[var(--text-secondary)]">
                        of {formatMoney(b.amount, b.currency)}
                      </span>
                    </span>
                    <span className="font-mono text-xs font-semibold tabular-nums">
                      {b.percentUsed}%
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-valuenow={Math.round(b.percentUsed)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${b.name} budget usage`}
                    className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]"
                  >
                    <div
                      className={`h-full rounded-full transition-all ${barColor}`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)] tabular-nums">
                    <span>Remaining: {formatMoney(b.remaining, b.currency)}</span>
                    <span>
                      Prev period: {formatMoney(b.previousSpent, b.currency)} (delta{" "}
                      {formatMoney(b.deltaVsPrevious, b.currency)})
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete budget?"
        description={
          deleteTarget ? `Delete "${deleteTarget.name}"? Transactions are unaffected.` : ""
        }
        confirmLabel="Delete budget"
        destructive
        isConfirming={isBusy}
        onConfirm={confirmDelete}
      />
    </div>
  );
}

export function SubscriptionsPanel({
  workspaceId,
  subscriptions,
  monthlyTotals,
  categories,
  onChanged,
  onError,
  onStatus,
}: {
  workspaceId: string;
  subscriptions: SubscriptionDto[];
  monthlyTotals: Array<{ currency: string; monthlyTotal: string; yearlyProjection: string }>;
  categories: FinanceCategoryDto[];
  onChanged: () => Promise<void>;
  onError: (msg: string | null) => void;
  onStatus: (msg: string | null) => void;
}) {
  const [name, setName] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [currency, setCurrency] = React.useState("USD");
  const [billingFrequency, setBillingFrequency] = React.useState<
    "WEEKLY" | "MONTHLY" | "QUARTERLY" | "YEARLY"
  >("MONTHLY");
  const [nextBillingAt, setNextBillingAt] = React.useState(TODAY());
  const [categoryId, setCategoryId] = React.useState("");
  const [cancellationUrl, setCancellationUrl] = React.useState("");
  const [isBusy, setIsBusy] = React.useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setIsBusy(true);
    onError(null);
    onStatus(null);
    try {
      const res = await fetch("/api/finance/subscriptions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          name,
          amount,
          currency,
          billingFrequency,
          nextBillingAt,
          categoryId: categoryId || null,
          cancellationUrl: cancellationUrl.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onError(json?.error?.message ?? "Unable to save subscription.");
        return;
      }
      setName("");
      setAmount("");
      setCancellationUrl("");
      onStatus("Subscription added.");
      await onChanged();
    } finally {
      setIsBusy(false);
    }
  }

  async function handleStatusChange(subId: string, status: SubscriptionDto["status"]) {
    const res = await fetch(`/api/finance/subscriptions/${subId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId, status }),
    });
    if (res.ok) {
      onStatus("Subscription status updated (manual tracking only).");
      await onChanged();
    }
  }

  async function handleDelete(subId: string) {
    const res = await fetch(
      `/api/finance/subscriptions/${subId}?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: "DELETE" },
    );
    if (res.ok) {
      onStatus("Subscription deleted.");
      await onChanged();
    }
  }

  return (
    <div className="grid gap-5">
      <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        <AlertTriangle
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]"
          aria-hidden="true"
        />
        <p>
          <strong className="text-[var(--text-primary)]">Manual status tracking only.</strong>{" "}
          Marking a subscription as Cancellation Pending or Cancelled updates your personal ledger
          only — NEXUS never cancels subscriptions with external providers on your behalf.
        </p>
      </div>

      {monthlyTotals.length > 0 ? (
        <div className="flex flex-wrap gap-3">
          {monthlyTotals.map((t) => (
            <Card key={t.currency} className="px-4 py-3">
              <p className="text-xs text-[var(--text-secondary)]">
                Active recurring ({t.currency})
              </p>
              <p className="mt-0.5 text-lg font-semibold tabular-nums">
                {formatMoney(t.monthlyTotal, t.currency)}/mo
              </p>
              <p className="text-xs text-[var(--text-tertiary)] tabular-nums">
                ~{formatMoney(t.yearlyProjection, t.currency)}/yr
              </p>
            </Card>
          ))}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Repeat className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
            Add subscription
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <Label htmlFor="sub-name">Name</Label>
              <Input
                id="sub-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Cloud storage"
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="sub-amount">Amount</Label>
              <Input
                id="sub-amount"
                required
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="9.99"
                className="mt-1 font-mono tabular-nums"
              />
            </div>
            <div>
              <Label htmlFor="sub-currency">Currency</Label>
              <select
                id="sub-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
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
              <Label htmlFor="sub-freq">Frequency</Label>
              <select
                id="sub-freq"
                value={billingFrequency}
                onChange={(e) => setBillingFrequency(e.target.value as typeof billingFrequency)}
                className="mt-1 flex h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
              >
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="YEARLY">Yearly</option>
              </select>
            </div>
            <div>
              <Label htmlFor="sub-next">Next billing date</Label>
              <Input
                id="sub-next"
                type="date"
                required
                value={nextBillingAt}
                onChange={(e) => setNextBillingAt(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="sub-cat">Category</Label>
              <select
                id="sub-cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="mt-1 flex h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
              >
                <option value="">Optional</option>
                {categories
                  .filter((c) => c.type === "EXPENSE")
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="sub-url">Provider cancellation page URL (optional)</Label>
              <Input
                id="sub-url"
                type="url"
                value={cancellationUrl}
                onChange={(e) => setCancellationUrl(e.target.value)}
                placeholder="https://provider.example/billing"
                className="mt-1"
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" isLoading={isBusy}>
                Add subscription
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {subscriptions.length === 0 ? (
        <Card className="p-6 text-sm text-[var(--text-secondary)]">
          No recurring subscriptions tracked yet.
        </Card>
      ) : (
        <div className="grid gap-3">
          {subscriptions.map((sub) => (
            <Card key={sub.id} className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-[var(--text-primary)]">{sub.name}</p>
                    <Badge variant="neutral">{sub.billingFrequency}</Badge>
                    {sub.daysUntil >= 0 && sub.daysUntil <= 7 && sub.status === "ACTIVE" ? (
                      <Badge variant="warning">
                        Due in {sub.daysUntil} day{sub.daysUntil === 1 ? "" : "s"}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
                    {formatMoney(sub.amount, sub.currency)} · Next billing {sub.nextBillingDate} ( ~
                    {formatMoney(sub.monthlyEquivalent, sub.currency)}/mo)
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`Status for ${sub.name}`}
                    value={sub.status}
                    onChange={(e) =>
                      handleStatusChange(sub.id, e.target.value as SubscriptionDto["status"])
                    }
                    className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs"
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="PAUSED">Paused</option>
                    <option value="CANCELLATION_PENDING">Cancellation pending</option>
                    <option value="CANCELLED">Cancelled (manual)</option>
                  </select>
                  {sub.cancellationUrl ? (
                    <Button asChild variant="secondary" size="sm">
                      <a href={sub.cancellationUrl} target="_blank" rel="noopener noreferrer">
                        Manage <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete subscription ${sub.name}`}
                    onClick={() => handleDelete(sub.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function SavingsAndAccountsPanel({
  workspaceId,
  accounts,
  savingsGoals,
  onChanged,
  onError,
  onStatus,
}: {
  workspaceId: string;
  accounts: FinancialAccountDto[];
  savingsGoals: SavingsGoalDto[];
  onChanged: () => Promise<void>;
  onError: (msg: string | null) => void;
  onStatus: (msg: string | null) => void;
}) {
  const [accName, setAccName] = React.useState("");
  const [accType, setAccType] = React.useState<FinancialAccountDto["type"]>("CHECKING");
  const [accCurrency, setAccCurrency] = React.useState("USD");
  const [accBalance, setAccBalance] = React.useState("0");
  const [goalTitle, setGoalTitle] = React.useState("");
  const [goalTarget, setGoalTarget] = React.useState("");
  const [goalCurrency, setGoalCurrency] = React.useState("USD");
  const [goalDate, setGoalDate] = React.useState("");
  const [depositDrafts, setDepositDrafts] = React.useState<Record<string, string>>({});
  const [isBusy, setIsBusy] = React.useState(false);

  async function handleAddAccount(e: React.FormEvent) {
    e.preventDefault();
    setIsBusy(true);
    onError(null);
    try {
      const res = await fetch("/api/finance/accounts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          name: accName,
          type: accType,
          currency: accCurrency,
          openingBalance: accBalance || "0",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onError(json?.error?.message ?? "Unable to create account.");
        return;
      }
      setAccName("");
      setAccBalance("0");
      onStatus("Account added.");
      await onChanged();
    } finally {
      setIsBusy(false);
    }
  }

  async function handleAddGoal(e: React.FormEvent) {
    e.preventDefault();
    setIsBusy(true);
    onError(null);
    try {
      const res = await fetch("/api/finance/savings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          title: goalTitle,
          targetAmount: goalTarget,
          currency: goalCurrency,
          targetDate: goalDate || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onError(json?.error?.message ?? "Unable to create savings goal.");
        return;
      }
      setGoalTitle("");
      setGoalTarget("");
      setGoalDate("");
      onStatus("Savings goal created.");
      await onChanged();
    } finally {
      setIsBusy(false);
    }
  }

  async function handleDeposit(goalId: string) {
    const amt = depositDrafts[goalId]?.trim();
    if (!amt) return;
    onError(null);
    const res = await fetch(`/api/finance/savings/${goalId}/contributions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId, amount: amt }),
    });
    const json = await res.json();
    if (!res.ok) {
      onError(json?.error?.message ?? "Unable to log contribution.");
      return;
    }
    setDepositDrafts((prev) => ({ ...prev, [goalId]: "" }));
    onStatus("Contribution recorded.");
    await onChanged();
  }

  async function handleRemoveContribution(goalId: string, contributionId: string) {
    const res = await fetch(
      `/api/finance/savings/${goalId}/contributions/${contributionId}?workspaceId=${encodeURIComponent(workspaceId)}`,
      { method: "DELETE" },
    );
    if (res.ok) {
      onStatus("Contribution reversed.");
      await onChanged();
    }
  }

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Wallet className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
            Accounts (recorded balances)
          </CardTitle>
          <CardDescription>
            Recorded balance = opening balance + logged income − logged expenses. Not synced with a
            bank feed.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <form onSubmit={handleAddAccount} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Input
              aria-label="Account name"
              required
              placeholder="Primary checking"
              value={accName}
              onChange={(e) => setAccName(e.target.value)}
            />
            <select
              aria-label="Account type"
              value={accType}
              onChange={(e) => setAccType(e.target.value as FinancialAccountDto["type"])}
              className="h-10 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
            >
              <option value="CHECKING">Checking</option>
              <option value="SAVINGS">Savings</option>
              <option value="CREDIT_CARD">Credit card</option>
              <option value="CASH">Cash</option>
              <option value="INVESTMENT">Investment</option>
              <option value="OTHER">Other</option>
            </select>
            <select
              aria-label="Account currency"
              value={accCurrency}
              onChange={(e) => setAccCurrency(e.target.value)}
              className="h-10 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
            >
              {COMMON_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <Input
              aria-label="Opening balance"
              inputMode="decimal"
              placeholder="Opening balance"
              value={accBalance}
              onChange={(e) => setAccBalance(e.target.value)}
              className="font-mono tabular-nums"
            />
            <Button type="submit" isLoading={isBusy}>
              Add account
            </Button>
          </form>

          {accounts.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No accounts added yet.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {accounts.map((acc) => (
                <div
                  key={acc.id}
                  className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-[var(--text-primary)]">{acc.name}</p>
                    <Badge variant="neutral">{acc.type.replace("_", " ")}</Badge>
                  </div>
                  <p className="mt-2 text-lg font-semibold tabular-nums">
                    {formatMoney(acc.recordedBalance, acc.currency)}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                    Opening: {formatMoney(acc.openingBalance, acc.currency)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <PiggyBank className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
            Savings goals
          </CardTitle>
          <CardDescription>
            Log contributions with exact decimal math and reverse entries if needed.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <form onSubmit={handleAddGoal} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Input
              aria-label="Savings goal title"
              required
              placeholder="Emergency fund"
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
            />
            <Input
              aria-label="Target amount"
              required
              inputMode="decimal"
              placeholder="Target amount"
              value={goalTarget}
              onChange={(e) => setGoalTarget(e.target.value)}
              className="font-mono tabular-nums"
            />
            <select
              aria-label="Savings currency"
              value={goalCurrency}
              onChange={(e) => setGoalCurrency(e.target.value)}
              className="h-10 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm"
            >
              {COMMON_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <Input
              aria-label="Target date"
              type="date"
              value={goalDate}
              onChange={(e) => setGoalDate(e.target.value)}
            />
            <Button type="submit" isLoading={isBusy}>
              Create goal
            </Button>
          </form>

          {savingsGoals.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No savings goals yet.</p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {savingsGoals.map((goal) => (
                <div
                  key={goal.id}
                  className="grid gap-3 rounded-[var(--radius-md)] border border-[var(--border)] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">{goal.title}</p>
                      <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                        {formatMoney(goal.currentAmount, goal.currency)} of{" "}
                        {formatMoney(goal.targetAmount, goal.currency)} ({goal.percent}%)
                        {goal.targetDate ? ` · Target ${goal.targetDate}` : ""}
                      </p>
                    </div>
                    <Badge variant={goal.status === "COMPLETED" ? "success" : "neutral"}>
                      {goal.status}
                    </Badge>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                    <div
                      className="h-full rounded-full bg-[var(--success)]"
                      style={{ width: `${goal.percent}%` }}
                    />
                  </div>
                  <div className="flex gap-2">
                    <Input
                      aria-label={`Contribution for ${goal.title}`}
                      inputMode="decimal"
                      placeholder="Add amount"
                      value={depositDrafts[goal.id] ?? ""}
                      onChange={(e) =>
                        setDepositDrafts((prev) => ({ ...prev, [goal.id]: e.target.value }))
                      }
                      className="h-9 font-mono tabular-nums"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => handleDeposit(goal.id)}
                    >
                      Log deposit
                    </Button>
                  </div>
                  {goal.contributions.length > 0 ? (
                    <ul className="divide-y divide-[var(--border)] text-xs">
                      {goal.contributions.slice(0, 4).map((c) => (
                        <li key={c.id} className="flex items-center justify-between py-1.5">
                          <span className="tabular-nums">
                            {c.occurredDate} ·{" "}
                            <strong className="font-mono">
                              +{formatMoney(c.amount, goal.currency)}
                            </strong>
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Reverse contribution"
                            onClick={() => handleRemoveContribution(goal.id, c.id)}
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
