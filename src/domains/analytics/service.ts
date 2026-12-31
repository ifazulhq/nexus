import { db } from "@/lib/db";
import { scaledToDisplayDecimal, subMoney, sumMoney, toScaledMoney } from "@/lib/money";
import { listCalendarOccurrences } from "@/domains/calendar/service";
import { listGoals } from "@/domains/goals/service";
import { listHabits } from "@/domains/habits/service";
import {
  buildDailyDateBuckets,
  calculateCompletionRate,
  detectUnusualExpenses,
  resolveAnalyticsWindow,
} from "./logic";

export async function getWorkspaceAnalytics(input: {
  workspaceId: string;
  userId: string;
  timezone: string;
  windowRaw?: string | null;
}) {
  const win = resolveAnalyticsWindow(input.windowRaw);

  const [tasksInWindow, overdueCount, goals, habitsResult, calendarOut, financeTxns, aiUsageRows] =
    await Promise.all([
      db.task.findMany({
        where: {
          workspaceId: input.workspaceId,
          archivedAt: null,
          parentTaskId: null,
          OR: [
            { createdAt: { gte: win.startUtc, lt: win.endUtc } },
            { completedAt: { gte: win.startUtc, lt: win.endUtc } },
          ],
        },
        select: { id: true, status: true, priority: true, createdAt: true, completedAt: true },
      }),
      db.task.count({
        where: {
          workspaceId: input.workspaceId,
          archivedAt: null,
          parentTaskId: null,
          status: { notIn: ["DONE", "CANCELLED"] },
          dueAt: { lt: new Date() },
        },
      }),
      listGoals(input.workspaceId),
      listHabits({ workspaceId: input.workspaceId, timezone: input.timezone }),
      listCalendarOccurrences({
        workspaceId: input.workspaceId,
        from: win.startUtc,
        to: win.endUtc,
        timezone: input.timezone,
      }),
      db.transaction.findMany({
        where: {
          workspaceId: input.workspaceId,
          ownerUserId: input.userId,
          occurredAt: { gte: win.startUtc, lt: win.endUtc },
        },
        include: { category: { select: { name: true } } },
        orderBy: { occurredAt: "desc" },
      }),
      db.aIUsageRecord.findMany({
        where: {
          workspaceId: input.workspaceId,
          userId: input.userId,
          createdAt: { gte: win.startUtc, lt: win.endUtc },
        },
        select: {
          provider: true,
          model: true,
          promptTokens: true,
          completionTokens: true,
          totalTokens: true,
          estimatedCostUsd: true,
        },
      }),
    ]);

  // 1. Productivity tasks & daily trend
  const dailyBuckets = buildDailyDateBuckets(win.startUtc, win.days);
  const createdByDay = new Map<string, number>();
  const completedByDay = new Map<string, number>();
  const priorityCounts: Record<string, number> = { LOW: 0, MEDIUM: 0, HIGH: 0, URGENT: 0 };
  let completedCount = 0;

  for (const t of tasksInWindow) {
    const cDay = t.createdAt.toISOString().slice(0, 10);
    if (createdByDay.has(cDay) || (t.createdAt >= win.startUtc && t.createdAt < win.endUtc)) {
      createdByDay.set(cDay, (createdByDay.get(cDay) ?? 0) + 1);
    }
    if (t.completedAt && t.completedAt >= win.startUtc && t.completedAt < win.endUtc) {
      completedCount++;
      const dDay = t.completedAt.toISOString().slice(0, 10);
      completedByDay.set(dDay, (completedByDay.get(dDay) ?? 0) + 1);
    }
    if (t.status !== "DONE" && t.status !== "CANCELLED") {
      priorityCounts[t.priority] = (priorityCounts[t.priority] ?? 0) + 1;
    }
  }

  const eligibleTasks = tasksInWindow.length;
  const completionRate = calculateCompletionRate(completedCount, eligibleTasks);

  // 2. Goals & Habits
  const goalStatusCounts = { ACTIVE: 0, COMPLETED: 0, PAUSED: 0, NOT_STARTED: 0, ARCHIVED: 0 };
  let activeProgressSum = 0;
  let activeProgressCount = 0;
  for (const g of goals) {
    goalStatusCounts[g.status] = (goalStatusCounts[g.status] ?? 0) + 1;
    if (g.status === "ACTIVE" || g.status === "COMPLETED") {
      activeProgressSum += g.progress.percent;
      activeProgressCount++;
    }
  }
  const avgGoalProgress =
    activeProgressCount > 0 ? Math.round(activeProgressSum / activeProgressCount) : null;

  const habitSummaries = habitsResult.items.map((h) => ({
    id: h.id,
    title: h.title,
    currentStreak: h.stats.currentStreak,
    unitLabel: h.stats.unitLabel,
    consistencyPercent: h.stats.consistencyPercent,
    todayStatus: h.todayStatus,
  }));
  const avgHabitConsistency =
    habitSummaries.length > 0
      ? Math.round(
          habitSummaries.reduce((acc, h) => acc + h.consistencyPercent, 0) / habitSummaries.length,
        )
      : null;

  // 3. Time-block allocation
  let totalMinutes = 0;
  const minutesByCategory = new Map<string, number>();
  for (const occ of calendarOut.occurrences) {
    const startMs = Date.parse(occ.startAt);
    const endMs = Date.parse(occ.endAt);
    const mins = Math.max(0, Math.round((endMs - startMs) / 60_000));
    totalMinutes += mins;
    const cat = occ.category?.trim() || "Uncategorized";
    minutesByCategory.set(cat, (minutesByCategory.get(cat) ?? 0) + mins);
  }
  const timeAllocation = Array.from(minutesByCategory.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([category, minutes]) => ({
      category,
      minutes,
      hours: Math.round((minutes / 60) * 10) / 10,
      sharePercent: totalMinutes > 0 ? Math.round((minutes / totalMinutes) * 1000) / 10 : 0,
    }));

  // 4. Finance analytics (grouped strictly by ISO 4217 currency)
  const finByCurrency = new Map<string, { income: bigint[]; expense: bigint[] }>();
  const expenseByCategory = new Map<
    string,
    { currency: string; category: string; total: bigint }
  >();
  const expensesForOutliers = financeTxns.filter((t) => t.type === "EXPENSE");

  for (const tx of financeTxns) {
    const bucket = finByCurrency.get(tx.currency) ?? { income: [], expense: [] };
    const amt = toScaledMoney(tx.amount);
    if (tx.type === "INCOME") bucket.income.push(amt);
    else if (tx.type === "EXPENSE") {
      bucket.expense.push(amt);
      const catName = tx.category?.name ?? "Uncategorized";
      const key = `${tx.currency}:${catName}`;
      const prev = expenseByCategory.get(key);
      expenseByCategory.set(key, {
        currency: tx.currency,
        category: catName,
        total: (prev?.total ?? 0n) + amt,
      });
    }
    finByCurrency.set(tx.currency, bucket);
  }

  const financeCurrencyTotals = Array.from(finByCurrency.entries()).map(([currency, b]) => {
    const inc = sumMoney(b.income);
    const exp = sumMoney(b.expense);
    return {
      currency,
      income: scaledToDisplayDecimal(inc),
      expense: scaledToDisplayDecimal(exp),
      net: scaledToDisplayDecimal(subMoney(inc, exp)),
    };
  });

  const unusualExpenses = detectUnusualExpenses(expensesForOutliers);

  // 5. AI Usage analytics
  let totalAiTokens = 0;
  let totalAiPrompt = 0;
  let totalAiCompletion = 0;
  let totalAiCostMicros = 0n;
  const aiByModel = new Map<
    string,
    { provider: string; model: string; requests: number; tokens: number }
  >();

  for (const r of aiUsageRows) {
    totalAiTokens += r.totalTokens;
    totalAiPrompt += r.promptTokens;
    totalAiCompletion += r.completionTokens;
    // estimatedCostUsd is Decimal(12,6) -> scale by 10^6 safely
    const parts = r.estimatedCostUsd.toString().split(".");
    const whole = BigInt(parts[0] ?? "0") * 1_000_000n;
    const frac = BigInt((parts[1] ?? "").slice(0, 6).padEnd(6, "0"));
    totalAiCostMicros += whole + frac;

    const k = `${r.provider}:${r.model}`;
    const prev = aiByModel.get(k);
    aiByModel.set(k, {
      provider: r.provider,
      model: r.model,
      requests: (prev?.requests ?? 0) + 1,
      tokens: (prev?.tokens ?? 0) + r.totalTokens,
    });
  }

  const costWhole = totalAiCostMicros / 1_000_000n;
  const costFrac = (totalAiCostMicros % 1_000_000n).toString().padStart(6, "0");

  return {
    window: {
      key: win.key,
      days: win.days,
      startDate: win.startUtc.toISOString().slice(0, 10),
      endDate: new Date(win.endUtc.getTime() - 1).toISOString().slice(0, 10),
    },
    productivity: {
      eligibleTasks,
      completedCount,
      overdueCount,
      completionRatePercent: completionRate.percent,
      denominatorLabel: completionRate.denominatorLabel,
      openByPriority: priorityCounts,
      dailyTrend: dailyBuckets.map((date) => ({
        date,
        created: createdByDay.get(date) ?? 0,
        completed: completedByDay.get(date) ?? 0,
      })),
    },
    goals: {
      total: goals.length,
      countsByStatus: goalStatusCounts,
      averageActiveProgressPercent: avgGoalProgress,
    },
    habits: {
      activeCount: habitSummaries.length,
      averageConsistency30dPercent: avgHabitConsistency,
      items: habitSummaries,
    },
    timeAllocation: {
      totalMinutes,
      totalHours: Math.round((totalMinutes / 60) * 10) / 10,
      conflictCount: calendarOut.conflictCount,
      byCategory: timeAllocation,
    },
    finance: {
      disclaimer:
        "Recorded ledger totals computed strictly from your manual and imported entries — not synced with a bank.",
      currencyTotals: financeCurrencyTotals,
      expenseByCategory: Array.from(expenseByCategory.values())
        .sort((a, b) => (b.total > a.total ? 1 : b.total < a.total ? -1 : 0))
        .map((c) => ({
          currency: c.currency,
          category: c.category,
          amount: scaledToDisplayDecimal(c.total),
        })),
      unusualExpenses,
    },
    aiUsage: {
      requestCount: aiUsageRows.length,
      promptTokens: totalAiPrompt,
      completionTokens: totalAiCompletion,
      totalTokens: totalAiTokens,
      estimatedCostUsd: `${costWhole.toString()}.${costFrac}`,
      byModel: Array.from(aiByModel.values()),
    },
  };
}
