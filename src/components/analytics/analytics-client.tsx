"use client";

import * as React from "react";
import { AlertTriangle, BarChart3, Bot, Calendar, Flame, Target, Wallet } from "lucide-react";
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
import { formatMoney } from "@/lib/money";

export interface AnalyticsPayload {
  window: { key: "7d" | "30d" | "90d"; days: number; startDate: string; endDate: string };
  productivity: {
    eligibleTasks: number;
    completedCount: number;
    overdueCount: number;
    completionRatePercent: number | null;
    denominatorLabel: string;
    openByPriority: Record<string, number>;
    dailyTrend: Array<{ date: string; created: number; completed: number }>;
  };
  goals: {
    total: number;
    countsByStatus: Record<string, number>;
    averageActiveProgressPercent: number | null;
  };
  habits: {
    activeCount: number;
    averageConsistency30dPercent: number | null;
    items: Array<{
      id: string;
      title: string;
      currentStreak: number;
      unitLabel: "day" | "week";
      consistencyPercent: number;
      todayStatus: "COMPLETED" | "SKIPPED" | null;
    }>;
  };
  timeAllocation: {
    totalMinutes: number;
    totalHours: number;
    conflictCount: number;
    byCategory: Array<{
      category: string;
      minutes: number;
      hours: number;
      sharePercent: number;
    }>;
  };
  finance: {
    disclaimer: string;
    currencyTotals: Array<{ currency: string; income: string; expense: string; net: string }>;
    expenseByCategory: Array<{ currency: string; category: string; amount: string }>;
    unusualExpenses: Array<{
      transactionId: string;
      merchant: string;
      currency: string;
      amount: string;
      occurredDate: string;
      categoryMean: string;
      ratioToMean: number;
      caveat: string;
    }>;
  };
  aiUsage: {
    requestCount: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    estimatedCostUsd: string;
    byModel: Array<{ provider: string; model: string; requests: number; tokens: number }>;
  };
}

export function AnalyticsClient({
  workspaceId,
  initialData,
}: {
  workspaceId: string;
  initialData: AnalyticsPayload;
}) {
  const [data, setData] = React.useState(initialData);
  const [loading, setLoading] = React.useState(false);

  async function switchWindow(windowKey: "7d" | "30d" | "90d") {
    setLoading(true);
    try {
      const params = new URLSearchParams({ workspaceId, window: windowKey });
      const res = await fetch(`/api/analytics?${params.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setData(json.data as AnalyticsPayload);
      }
    } finally {
      setLoading(false);
    }
  }

  // Show up to the most recent 14 days in the compact SVG bar chart so labels never collide on mobile
  const chartSeries = data.productivity.dailyTrend.slice(-14);
  const maxBar = Math.max(1, ...chartSeries.map((d) => Math.max(d.created, d.completed)));

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Analytics
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)] tabular-nums">
            Live workspace metrics for {data.window.startDate} through {data.window.endDate} (UTC).
            Every chart includes an explicit denominator and accessible data table.
          </p>
        </div>
        <div className="flex gap-1.5">
          {(["7d", "30d", "90d"] as const).map((key) => (
            <Button
              key={key}
              type="button"
              size="sm"
              variant={data.window.key === key ? "primary" : "secondary"}
              disabled={loading}
              onClick={() => switchWindow(key)}
            >
              {key === "7d" ? "7 days" : key === "30d" ? "30 days" : "90 days"}
            </Button>
          ))}
        </div>
      </div>

      {/* Productivity KPIs */}
      <section aria-labelledby="prod-analytics-heading" className="grid gap-4">
        <h2
          id="prod-analytics-heading"
          className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]"
        >
          <BarChart3 className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
          Productivity & task velocity
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4">
            <p className="text-xs font-medium text-[var(--text-secondary)]">Completion rate</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {data.productivity.completionRatePercent !== null
                ? `${data.productivity.completionRatePercent}%`
                : "—"}
            </p>
            <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
              {data.productivity.denominatorLabel}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-[var(--text-secondary)]">Completed in window</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {data.productivity.completedCount}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-[var(--text-secondary)]">Currently overdue</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {data.productivity.overdueCount}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-[var(--text-secondary)]">Open urgent / high</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {(data.productivity.openByPriority.URGENT ?? 0) +
                (data.productivity.openByPriority.HIGH ?? 0)}
            </p>
          </Card>
        </div>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Tasks created vs completed (recent 14 days)</CardTitle>
            <CardDescription className="text-xs">
              Blue bars: created · Teal bars: completed. Paired with exact table below.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <figure>
              <svg
                role="img"
                aria-label={`Bar chart comparing daily tasks created and completed from ${chartSeries[0]?.date ?? ""} to ${chartSeries[chartSeries.length - 1]?.date ?? ""}`}
                viewBox={`0 0 ${Math.max(chartSeries.length, 1) * 40} 140`}
                className="h-36 w-full"
                preserveAspectRatio="none"
              >
                {chartSeries.map((day, idx) => {
                  const x = idx * 40 + 6;
                  const createdH = Math.round((day.created / maxBar) * 100);
                  const completedH = Math.round((day.completed / maxBar) * 100);
                  return (
                    <g key={day.date}>
                      <rect
                        x={x}
                        y={114 - createdH}
                        width={11}
                        height={Math.max(2, createdH)}
                        rx={2}
                        fill="#3f5be4"
                      />
                      <rect
                        x={x + 14}
                        y={114 - completedH}
                        width={11}
                        height={Math.max(2, completedH)}
                        rx={2}
                        fill="#16a68a"
                      />
                      <text x={x + 12} y={132} textAnchor="middle" fontSize={9} fill="#6c7380">
                        {day.date.slice(8)}
                      </text>
                    </g>
                  );
                })}
              </svg>
              <figcaption className="mt-1 text-[11px] text-[var(--text-tertiary)]">
                Day of month ({chartSeries[0]?.date.slice(0, 7) ?? ""}). Maximum daily count:{" "}
                {maxBar}.
              </figcaption>
            </figure>

            <details className="text-xs">
              <summary className="cursor-pointer font-medium text-[var(--accent-solid)]">
                View paired data table
              </summary>
              <div className="mt-2">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Created</TableHead>
                      <TableHead className="text-right">Completed</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {chartSeries.map((row) => (
                      <TableRow key={row.date}>
                        <TableCell className="font-mono text-xs tabular-nums">{row.date}</TableCell>
                        <TableCell className="text-right tabular-nums">{row.created}</TableCell>
                        <TableCell className="text-right tabular-nums">{row.completed}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </details>
          </CardContent>
        </Card>
      </section>

      {/* Goals, Habits & Time Allocation */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Target className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
              Goals & habits consistency
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
                <p className="text-xs text-[var(--text-secondary)]">Avg active goal progress</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">
                  {data.goals.averageActiveProgressPercent !== null
                    ? `${data.goals.averageActiveProgressPercent}%`
                    : "—"}
                </p>
                <p className="text-[11px] text-[var(--text-tertiary)] tabular-nums">
                  {data.goals.total} total goal(s)
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
                <p className="text-xs text-[var(--text-secondary)]">Habit consistency (30d)</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">
                  {data.habits.averageConsistency30dPercent !== null
                    ? `${data.habits.averageConsistency30dPercent}%`
                    : "—"}
                </p>
                <p className="text-[11px] text-[var(--text-tertiary)] tabular-nums">
                  {data.habits.activeCount} active habit(s)
                </p>
              </div>
            </div>
            {data.habits.items.length > 0 ? (
              <ul className="divide-y divide-[var(--border)] text-xs">
                {data.habits.items.slice(0, 5).map((h) => (
                  <li key={h.id} className="flex items-center justify-between py-2">
                    <span className="flex items-center gap-1.5 font-medium">
                      <Flame
                        className="h-3.5 w-3.5 text-[var(--accent-solid)]"
                        aria-hidden="true"
                      />
                      {h.title}
                    </span>
                    <span className="font-mono text-[var(--text-secondary)] tabular-nums">
                      {h.consistencyPercent}% · {h.currentStreak} {h.unitLabel} streak
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">No habits logged yet.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Calendar className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
              Time allocation ({data.timeAllocation.totalHours}h scheduled)
            </CardTitle>
            <CardDescription className="text-xs">
              {data.timeAllocation.conflictCount} overlapping event(s) detected in window.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {data.timeAllocation.byCategory.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                No calendar blocks scheduled inside this window.
              </p>
            ) : (
              data.timeAllocation.byCategory.map((cat) => (
                <div key={cat.category} className="grid gap-1">
                  <div className="flex justify-between text-xs tabular-nums">
                    <span className="font-medium text-[var(--text-primary)]">{cat.category}</span>
                    <span className="font-mono text-[var(--text-secondary)]">
                      {cat.hours}h ({cat.sharePercent}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent-solid)]"
                      style={{ width: `${Math.min(100, cat.sharePercent)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Finance Analytics */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Wallet className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
            Finance breakdown (private to you)
          </CardTitle>
          <CardDescription className="text-xs">{data.finance.disclaimer}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {data.finance.currencyTotals.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">
              No financial entries recorded inside this window.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Currency</TableHead>
                  <TableHead className="text-right">Income</TableHead>
                  <TableHead className="text-right">Expenses</TableHead>
                  <TableHead className="text-right">Net recorded</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.finance.currencyTotals.map((row) => (
                  <TableRow key={row.currency}>
                    <TableCell className="font-semibold">{row.currency}</TableCell>
                    <TableCell className="text-right font-mono text-[var(--success-text)] tabular-nums">
                      {formatMoney(row.income, row.currency)}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {formatMoney(row.expense, row.currency)}
                    </TableCell>
                    <TableCell className="text-right font-mono font-semibold tabular-nums">
                      {formatMoney(row.net, row.currency)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          {data.finance.unusualExpenses.length > 0 ? (
            <div className="rounded-[var(--radius-md)] border border-[#f5dfa9] bg-[var(--warning-soft)] p-3 text-xs text-[var(--warning-text)]">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                Notable expense outliers ({data.finance.unusualExpenses.length})
              </p>
              <ul className="mt-1.5 grid gap-1 tabular-nums">
                {data.finance.unusualExpenses.map((u) => (
                  <li key={u.transactionId}>
                    <strong>{u.merchant}</strong> ({u.occurredDate}):{" "}
                    {formatMoney(u.amount, u.currency)} — {u.ratioToMean}× window mean (
                    {formatMoney(u.categoryMean, u.currency)}). {u.caveat}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* AI Usage Analytics */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Bot className="h-4 w-4 text-[var(--ai-accent)]" aria-hidden="true" />
            AI usage & estimated cost ({data.window.key})
          </CardTitle>
          <CardDescription className="text-xs">
            Server-tracked tokens and reference-rate estimates (not an official provider invoice).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div className="flex flex-wrap gap-4 text-sm tabular-nums">
            <span>
              Requests: <strong>{data.aiUsage.requestCount}</strong>
            </span>
            <span>
              Total tokens: <strong>{data.aiUsage.totalTokens.toLocaleString()}</strong>
            </span>
            <span>
              Estimated cost:{" "}
              <Badge variant="neutral" className="font-mono">
                ${data.aiUsage.estimatedCostUsd}
              </Badge>
            </span>
          </div>
          {data.aiUsage.byModel.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Provider</TableHead>
                  <TableHead>Model</TableHead>
                  <TableHead className="text-right">Requests</TableHead>
                  <TableHead className="text-right">Tokens</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.aiUsage.byModel.map((m) => (
                  <TableRow key={`${m.provider}-${m.model}`}>
                    <TableCell className="capitalize">{m.provider}</TableCell>
                    <TableCell className="font-mono text-xs">{m.model}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.requests}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {m.tokens.toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
