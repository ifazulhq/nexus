import type {
  BillingFrequency,
  BudgetPeriod,
  FinanceCategoryType,
  FinancialAccountType,
  Prisma,
  SavingsGoalStatus,
  SubscriptionStatus,
  TransactionSource,
  TransactionType,
} from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordActivityEvent, recordAuditEvent } from "@/lib/audit";
import {
  addMoney,
  mulDivMoney,
  normalizeCurrency,
  parseMoneyToScaled,
  percentOfMoney,
  scaledToDecimalString,
  scaledToDisplayDecimal,
  subMoney,
  sumMoney,
  toScaledMoney,
} from "@/lib/money";
import {
  buildTransactionDedupeHash,
  escapeCsvCell,
  normalizeCsvRows,
  parseCsv,
  suggestColumnMapping,
} from "./csv";
import {
  computeBudgetWindow,
  computeMonthlyEquivalentScaled,
  daysUntilUtc,
  evaluateBudgetStatus,
} from "./logic";
import { sanitizeOptionalHttpUrl, type CsvColumnMapping } from "./schemas";

const DEFAULT_CATEGORIES: ReadonlyArray<{
  name: string;
  type: FinanceCategoryType;
  color: string;
}> = [
  { name: "Salary", type: "INCOME", color: "#16a68a" },
  { name: "Freelance", type: "INCOME", color: "#0f766e" },
  { name: "Other Income", type: "INCOME", color: "#3f5be4" },
  { name: "Housing", type: "EXPENSE", color: "#475569" },
  { name: "Groceries", type: "EXPENSE", color: "#16a68a" },
  { name: "Dining", type: "EXPENSE", color: "#e6a23c" },
  { name: "Transport", type: "EXPENSE", color: "#3f5be4" },
  { name: "Utilities", type: "EXPENSE", color: "#64748b" },
  { name: "Healthcare", type: "EXPENSE", color: "#c93b3b" },
  { name: "Subscriptions", type: "EXPENSE", color: "#7c3aed" },
  { name: "Shopping", type: "EXPENSE", color: "#db2777" },
  { name: "Entertainment", type: "EXPENSE", color: "#0284c7" },
  { name: "Education", type: "EXPENSE", color: "#2563eb" },
  { name: "Travel", type: "EXPENSE", color: "#0d9488" },
  { name: "Savings", type: "TRANSFER", color: "#16a68a" },
  { name: "Transfer", type: "TRANSFER", color: "#6c7380" },
];

function parseDateInput(raw: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T12:00:00.000Z`);
  }
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) {
    throw new AppError("VALIDATION_ERROR", "Invalid date value.", 400);
  }
  return dt;
}

export async function ensureDefaultFinanceCategories(workspaceId: string): Promise<void> {
  const existingCount = await db.financeCategory.count({ where: { workspaceId } });
  if (existingCount > 0) return;

  await db.financeCategory.createMany({
    data: DEFAULT_CATEGORIES.map((c) => ({
      workspaceId,
      name: c.name,
      type: c.type,
      color: c.color,
      isSystem: true,
    })),
    skipDuplicates: true,
  });
}

async function assertAccountOwned(
  workspaceId: string,
  ownerUserId: string,
  accountId: string | null | undefined,
): Promise<void> {
  if (!accountId) return;
  const account = await db.financialAccount.findFirst({
    where: { id: accountId, workspaceId, ownerUserId },
    select: { id: true },
  });
  if (!account) {
    throw new AppError("NOT_FOUND", "Financial account not found.", 404);
  }
}

async function assertCategoryInWorkspace(
  workspaceId: string,
  categoryId: string | null | undefined,
): Promise<void> {
  if (!categoryId) return;
  const cat = await db.financeCategory.findFirst({
    where: { id: categoryId, workspaceId },
    select: { id: true },
  });
  if (!cat) {
    throw new AppError("NOT_FOUND", "Finance category not found.", 404);
  }
}

// =============================================================================
// Categories
// =============================================================================

export async function listCategories(workspaceId: string) {
  await ensureDefaultFinanceCategories(workspaceId);
  const items = await db.financeCategory.findMany({
    where: { workspaceId },
    orderBy: [{ type: "asc" }, { name: "asc" }],
  });
  return items.map((c) => ({
    id: c.id,
    name: c.name,
    type: c.type,
    icon: c.icon,
    color: c.color,
    isSystem: c.isSystem,
  }));
}

export async function createCategory(
  workspaceId: string,
  input: {
    name: string;
    type: FinanceCategoryType;
    icon?: string | null;
    color?: string | null;
  },
) {
  await ensureDefaultFinanceCategories(workspaceId);
  const existing = await db.financeCategory.findFirst({
    where: { workspaceId, type: input.type, name: { equals: input.name, mode: "insensitive" } },
    select: { id: true },
  });
  if (existing) {
    throw new AppError("CONFLICT", "A category with that name and type already exists.", 409);
  }
  const created = await db.financeCategory.create({
    data: {
      workspaceId,
      name: input.name,
      type: input.type,
      icon: input.icon ?? null,
      color: input.color ?? null,
      isSystem: false,
    },
  });
  return {
    id: created.id,
    name: created.name,
    type: created.type,
    icon: created.icon,
    color: created.color,
    isSystem: created.isSystem,
  };
}

export async function updateCategory(
  workspaceId: string,
  categoryId: string,
  input: { name?: string; icon?: string | null; color?: string | null },
) {
  const existing = await db.financeCategory.findFirst({
    where: { id: categoryId, workspaceId },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Finance category not found.", 404);
  }
  if (input.name && input.name.toLowerCase() !== existing.name.toLowerCase()) {
    const clash = await db.financeCategory.findFirst({
      where: {
        workspaceId,
        type: existing.type,
        name: { equals: input.name, mode: "insensitive" },
        NOT: { id: categoryId },
      },
      select: { id: true },
    });
    if (clash) {
      throw new AppError("CONFLICT", "A category with that name already exists.", 409);
    }
  }
  const updated = await db.financeCategory.update({
    where: { id: categoryId },
    data: {
      name: input.name ?? existing.name,
      icon: input.icon !== undefined ? input.icon : existing.icon,
      color: input.color !== undefined ? input.color : existing.color,
    },
  });
  return {
    id: updated.id,
    name: updated.name,
    type: updated.type,
    icon: updated.icon,
    color: updated.color,
    isSystem: updated.isSystem,
  };
}

export async function deleteCategory(workspaceId: string, categoryId: string) {
  const existing = await db.financeCategory.findFirst({
    where: { id: categoryId, workspaceId },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Finance category not found.", 404);
  }
  if (existing.isSystem) {
    throw new AppError("VALIDATION_ERROR", "System categories cannot be deleted.", 400);
  }
  await db.financeCategory.delete({ where: { id: categoryId } });
}

// =============================================================================
// Financial Accounts (private to ownerUserId)
// =============================================================================

export async function listAccounts(workspaceId: string, ownerUserId: string) {
  const [accounts, txns] = await Promise.all([
    db.financialAccount.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: [{ isArchived: "asc" }, { createdAt: "asc" }],
    }),
    db.transaction.findMany({
      where: { workspaceId, ownerUserId, accountId: { not: null } },
      select: { accountId: true, type: true, amount: true, currency: true },
    }),
  ]);

  const deltas = new Map<string, bigint>();
  const transferTotals = new Map<string, bigint>();

  for (const t of txns) {
    if (!t.accountId) continue;
    const amt = toScaledMoney(t.amount);
    if (t.type === "INCOME") {
      deltas.set(t.accountId, (deltas.get(t.accountId) ?? 0n) + amt);
    } else if (t.type === "EXPENSE") {
      deltas.set(t.accountId, (deltas.get(t.accountId) ?? 0n) - amt);
    } else {
      transferTotals.set(t.accountId, (transferTotals.get(t.accountId) ?? 0n) + amt);
    }
  }

  return accounts.map((a) => {
    const opening = toScaledMoney(a.openingBalance);
    const delta = deltas.get(a.id) ?? 0n;
    const recorded = addMoney(opening, delta);
    return {
      id: a.id,
      name: a.name,
      type: a.type,
      currency: a.currency,
      openingBalance: scaledToDisplayDecimal(opening),
      recordedBalance: scaledToDisplayDecimal(recorded),
      transferVolume: scaledToDisplayDecimal(transferTotals.get(a.id) ?? 0n),
      isArchived: a.isArchived,
      createdAt: a.createdAt.toISOString(),
    };
  });
}

export async function createAccount(
  workspaceId: string,
  ownerUserId: string,
  input: {
    name: string;
    type: FinancialAccountType;
    currency: string;
    openingBalance: string;
  },
) {
  const openingScaled = parseMoneyToScaled(input.openingBalance);
  const account = await db.financialAccount.create({
    data: {
      workspaceId,
      ownerUserId,
      name: input.name,
      type: input.type,
      currency: normalizeCurrency(input.currency),
      openingBalance: scaledToDecimalString(openingScaled),
    },
  });
  return {
    id: account.id,
    name: account.name,
    type: account.type,
    currency: account.currency,
    openingBalance: scaledToDisplayDecimal(openingScaled),
    recordedBalance: scaledToDisplayDecimal(openingScaled),
    transferVolume: "0.00",
    isArchived: account.isArchived,
    createdAt: account.createdAt.toISOString(),
  };
}

export async function updateAccount(
  workspaceId: string,
  ownerUserId: string,
  accountId: string,
  input: {
    name?: string;
    type?: FinancialAccountType;
    openingBalance?: string;
    isArchived?: boolean;
  },
) {
  const existing = await db.financialAccount.findFirst({
    where: { id: accountId, workspaceId, ownerUserId },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Financial account not found.", 404);
  }
  const openingScaled =
    input.openingBalance !== undefined
      ? parseMoneyToScaled(input.openingBalance)
      : toScaledMoney(existing.openingBalance);

  const updated = await db.financialAccount.update({
    where: { id: accountId },
    data: {
      name: input.name ?? existing.name,
      type: input.type ?? existing.type,
      openingBalance: scaledToDecimalString(openingScaled),
      isArchived: input.isArchived ?? existing.isArchived,
    },
  });
  return {
    id: updated.id,
    name: updated.name,
    type: updated.type,
    currency: updated.currency,
    openingBalance: scaledToDisplayDecimal(openingScaled),
    isArchived: updated.isArchived,
  };
}

export async function deleteAccount(
  workspaceId: string,
  ownerUserId: string,
  accountId: string,
  requestId?: string,
) {
  const existing = await db.financialAccount.findFirst({
    where: { id: accountId, workspaceId, ownerUserId },
    select: { id: true, name: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Financial account not found.", 404);
  }
  await db.financialAccount.delete({ where: { id: accountId } });
  await recordAuditEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: "finance.account.deleted",
    entityType: "financial_account",
    entityId: accountId,
    result: "SUCCESS",
    requestId,
  });
}

// =============================================================================
// Transactions (private to ownerUserId)
// =============================================================================

function serializeTransaction(t: {
  id: string;
  accountId: string | null;
  categoryId: string | null;
  importBatchId: string | null;
  type: TransactionType;
  amount: { toString(): string };
  currency: string;
  merchant: string | null;
  description: string | null;
  occurredAt: Date;
  source: TransactionSource;
  createdAt: Date;
  updatedAt: Date;
  account?: { id: string; name: string } | null;
  category?: { id: string; name: string; color: string | null } | null;
}) {
  return {
    id: t.id,
    accountId: t.accountId,
    accountName: t.account?.name ?? null,
    categoryId: t.categoryId,
    categoryName: t.category?.name ?? null,
    categoryColor: t.category?.color ?? null,
    importBatchId: t.importBatchId,
    type: t.type,
    amount: scaledToDisplayDecimal(toScaledMoney(t.amount)),
    currency: t.currency,
    merchant: t.merchant,
    description: t.description,
    occurredAt: t.occurredAt.toISOString(),
    occurredDate: t.occurredAt.toISOString().slice(0, 10),
    source: t.source,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

export async function listTransactions(input: {
  workspaceId: string;
  ownerUserId: string;
  q?: string;
  type?: TransactionType;
  categoryId?: string;
  accountId?: string;
  currency?: string;
  source?: TransactionSource;
  from?: Date;
  to?: Date;
  cursor?: string;
  limit?: number;
}) {
  await ensureDefaultFinanceCategories(input.workspaceId);
  const take = Math.min(Math.max(input.limit ?? 50, 1), 200);

  const where: Prisma.TransactionWhereInput = {
    workspaceId: input.workspaceId,
    ownerUserId: input.ownerUserId,
  };
  if (input.type) where.type = input.type;
  if (input.categoryId) where.categoryId = input.categoryId;
  if (input.accountId) where.accountId = input.accountId;
  if (input.currency) where.currency = normalizeCurrency(input.currency);
  if (input.source) where.source = input.source;
  if (input.from || input.to) {
    where.occurredAt = {
      ...(input.from ? { gte: input.from } : {}),
      ...(input.to ? { lte: input.to } : {}),
    };
  }
  if (input.q && input.q.trim()) {
    const query = input.q.trim();
    where.OR = [
      { merchant: { contains: query, mode: "insensitive" } },
      { description: { contains: query, mode: "insensitive" } },
    ];
  }

  const rows = await db.transaction.findMany({
    where,
    include: {
      account: { select: { id: true, name: true } },
      category: { select: { id: true, name: true, color: true } },
    },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    take: take + 1,
    ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > take;
  const page = hasMore ? rows.slice(0, take) : rows;
  const nextCursor = hasMore ? (page[page.length - 1]?.id ?? null) : null;

  return {
    items: page.map(serializeTransaction),
    nextCursor,
    hasMore,
  };
}

export async function getTransactionById(
  workspaceId: string,
  ownerUserId: string,
  transactionId: string,
) {
  const row = await db.transaction.findFirst({
    where: { id: transactionId, workspaceId, ownerUserId },
    include: {
      account: { select: { id: true, name: true } },
      category: { select: { id: true, name: true, color: true } },
    },
  });
  if (!row) {
    throw new AppError("NOT_FOUND", "Transaction not found.", 404);
  }
  return serializeTransaction(row);
}

export async function createTransaction(
  workspaceId: string,
  ownerUserId: string,
  input: {
    accountId?: string | null;
    categoryId?: string | null;
    type: TransactionType;
    amount: string;
    currency: string;
    merchant?: string | null;
    description?: string | null;
    occurredAt: string;
    source?: TransactionSource;
  },
) {
  await Promise.all([
    ensureDefaultFinanceCategories(workspaceId),
    assertAccountOwned(workspaceId, ownerUserId, input.accountId),
    assertCategoryInWorkspace(workspaceId, input.categoryId),
  ]);

  const amountScaled = parseMoneyToScaled(input.amount);
  if (amountScaled <= 0n) {
    throw new AppError("VALIDATION_ERROR", "Transaction amount must be positive.", 400);
  }
  const amountDecimal = scaledToDecimalString(amountScaled);
  const currency = normalizeCurrency(input.currency);
  const occurredAt = parseDateInput(input.occurredAt);
  const merchant = input.merchant?.trim() || null;
  const description = input.description?.trim() || null;

  const created = await db.transaction.create({
    data: {
      workspaceId,
      ownerUserId,
      accountId: input.accountId ?? null,
      categoryId: input.categoryId ?? null,
      type: input.type,
      amount: amountDecimal,
      currency,
      merchant,
      description,
      occurredAt,
      source: input.source ?? "MANUAL",
      dedupeHash: buildTransactionDedupeHash({
        workspaceId,
        ownerUserId,
        occurredDateIso: occurredAt.toISOString().slice(0, 10),
        type: input.type,
        amountDecimal,
        currency,
        merchant,
        description,
      }),
    },
    include: {
      account: { select: { id: true, name: true } },
      category: { select: { id: true, name: true, color: true } },
    },
  });

  await recordActivityEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: "finance.transaction.created",
    entityType: "transaction",
    entityId: created.id,
    metadata: { type: created.type, currency: created.currency },
  });

  return serializeTransaction(created);
}

export async function updateTransaction(
  workspaceId: string,
  ownerUserId: string,
  transactionId: string,
  input: {
    accountId?: string | null;
    categoryId?: string | null;
    type?: TransactionType;
    amount?: string;
    currency?: string;
    merchant?: string | null;
    description?: string | null;
    occurredAt?: string;
  },
) {
  const existing = await db.transaction.findFirst({
    where: { id: transactionId, workspaceId, ownerUserId },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Transaction not found.", 404);
  }
  await Promise.all([
    input.accountId !== undefined
      ? assertAccountOwned(workspaceId, ownerUserId, input.accountId)
      : Promise.resolve(),
    input.categoryId !== undefined
      ? assertCategoryInWorkspace(workspaceId, input.categoryId)
      : Promise.resolve(),
  ]);

  const amountScaled =
    input.amount !== undefined ? parseMoneyToScaled(input.amount) : toScaledMoney(existing.amount);
  if (amountScaled <= 0n) {
    throw new AppError("VALIDATION_ERROR", "Transaction amount must be positive.", 400);
  }
  const amountDecimal = scaledToDecimalString(amountScaled);
  const type = input.type ?? existing.type;
  const currency = input.currency ? normalizeCurrency(input.currency) : existing.currency;
  const merchant =
    input.merchant !== undefined ? input.merchant?.trim() || null : existing.merchant;
  const description =
    input.description !== undefined ? input.description?.trim() || null : existing.description;
  const occurredAt = input.occurredAt ? parseDateInput(input.occurredAt) : existing.occurredAt;

  const updated = await db.transaction.update({
    where: { id: transactionId },
    data: {
      accountId: input.accountId !== undefined ? input.accountId : existing.accountId,
      categoryId: input.categoryId !== undefined ? input.categoryId : existing.categoryId,
      type,
      amount: amountDecimal,
      currency,
      merchant,
      description,
      occurredAt,
      dedupeHash: buildTransactionDedupeHash({
        workspaceId,
        ownerUserId,
        occurredDateIso: occurredAt.toISOString().slice(0, 10),
        type,
        amountDecimal,
        currency,
        merchant,
        description,
      }),
    },
    include: {
      account: { select: { id: true, name: true } },
      category: { select: { id: true, name: true, color: true } },
    },
  });
  return serializeTransaction(updated);
}

export async function deleteTransaction(
  workspaceId: string,
  ownerUserId: string,
  transactionId: string,
  requestId?: string,
) {
  const existing = await db.transaction.findFirst({
    where: { id: transactionId, workspaceId, ownerUserId },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Transaction not found.", 404);
  }
  await db.transaction.delete({ where: { id: transactionId } });
  await recordAuditEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: "finance.transaction.deleted",
    entityType: "transaction",
    entityId: transactionId,
    result: "SUCCESS",
    requestId,
  });
}

// =============================================================================
// Budgets (private to ownerUserId)
// =============================================================================

export async function listBudgets(
  workspaceId: string,
  ownerUserId: string,
  referenceDate: Date = new Date(),
) {
  const budgets = await db.budget.findMany({
    where: { workspaceId, ownerUserId },
    include: { category: { select: { id: true, name: true, color: true } } },
    orderBy: [{ createdAt: "desc" }],
  });

  if (budgets.length === 0) return [];

  // Fetch all expenses across earliest prevStartUtc..latest endUtc once
  const windows = budgets.map((b) =>
    computeBudgetWindow(b.period, b.startDate, b.endDate, referenceDate),
  );
  const minStart = new Date(Math.min(...windows.map((w) => w.prevStartUtc.getTime())));
  const maxEnd = new Date(Math.max(...windows.map((w) => w.endUtc.getTime())));

  const expenses = await db.transaction.findMany({
    where: {
      workspaceId,
      ownerUserId,
      type: "EXPENSE",
      occurredAt: { gte: minStart, lt: maxEnd },
    },
    select: { amount: true, currency: true, categoryId: true, occurredAt: true },
  });

  return budgets.map((b, idx) => {
    const win = windows[idx]!;
    const limitScaled = toScaledMoney(b.amount);
    let spentScaled = 0n;
    let prevSpentScaled = 0n;

    for (const tx of expenses) {
      if (tx.currency !== b.currency) continue;
      if (b.categoryId && tx.categoryId !== b.categoryId) continue;
      const t = tx.occurredAt.getTime();
      const amt = toScaledMoney(tx.amount);
      if (t >= win.startUtc.getTime() && t < win.endUtc.getTime()) {
        spentScaled += amt;
      } else if (t >= win.prevStartUtc.getTime() && t < win.prevEndUtc.getTime()) {
        prevSpentScaled += amt;
      }
    }

    const evalRes = evaluateBudgetStatus({
      spentScaled,
      limitScaled,
      previousSpentScaled: prevSpentScaled,
      alertThreshold: b.alertThreshold,
    });

    return {
      id: b.id,
      name: b.name,
      categoryId: b.categoryId,
      categoryName: b.category?.name ?? "All expenses",
      categoryColor: b.category?.color ?? null,
      currency: b.currency,
      period: b.period,
      startDate: b.startDate.toISOString().slice(0, 10),
      endDate: b.endDate ? b.endDate.toISOString().slice(0, 10) : null,
      alertThreshold: b.alertThreshold,
      amount: scaledToDisplayDecimal(limitScaled),
      spent: scaledToDisplayDecimal(spentScaled),
      previousSpent: scaledToDisplayDecimal(prevSpentScaled),
      remaining: scaledToDisplayDecimal(evalRes.remainingScaled),
      deltaVsPrevious: scaledToDisplayDecimal(evalRes.deltaVsPreviousScaled),
      percentUsed: evalRes.percentUsed,
      status: evalRes.status,
      windowStart: win.startUtc.toISOString().slice(0, 10),
      windowEnd: new Date(win.endUtc.getTime() - 1).toISOString().slice(0, 10),
    };
  });
}

export async function createBudget(
  workspaceId: string,
  ownerUserId: string,
  input: {
    categoryId?: string | null;
    name: string;
    amount: string;
    currency: string;
    period: BudgetPeriod;
    startDate: string;
    endDate?: string | null;
    alertThreshold: number;
  },
) {
  await assertCategoryInWorkspace(workspaceId, input.categoryId);
  const startDate = parseDateInput(input.startDate);
  const endDate = input.endDate ? parseDateInput(input.endDate) : null;
  if (endDate && endDate < startDate) {
    throw new AppError("VALIDATION_ERROR", "Budget end date must be on or after start date.", 400);
  }
  const created = await db.budget.create({
    data: {
      workspaceId,
      ownerUserId,
      categoryId: input.categoryId ?? null,
      name: input.name,
      amount: scaledToDecimalString(parseMoneyToScaled(input.amount)),
      currency: normalizeCurrency(input.currency),
      period: input.period,
      startDate,
      endDate,
      alertThreshold: input.alertThreshold,
    },
  });
  return { id: created.id };
}

export async function updateBudget(
  workspaceId: string,
  ownerUserId: string,
  budgetId: string,
  input: {
    categoryId?: string | null;
    name?: string;
    amount?: string;
    currency?: string;
    period?: BudgetPeriod;
    startDate?: string;
    endDate?: string | null;
    alertThreshold?: number;
  },
) {
  const existing = await db.budget.findFirst({
    where: { id: budgetId, workspaceId, ownerUserId },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Budget not found.", 404);
  }
  if (input.categoryId !== undefined) {
    await assertCategoryInWorkspace(workspaceId, input.categoryId);
  }
  const startDate = input.startDate ? parseDateInput(input.startDate) : existing.startDate;
  const endDate =
    input.endDate !== undefined
      ? input.endDate
        ? parseDateInput(input.endDate)
        : null
      : existing.endDate;
  if (endDate && endDate < startDate) {
    throw new AppError("VALIDATION_ERROR", "Budget end date must be on or after start date.", 400);
  }
  await db.budget.update({
    where: { id: budgetId },
    data: {
      categoryId: input.categoryId !== undefined ? input.categoryId : existing.categoryId,
      name: input.name ?? existing.name,
      amount:
        input.amount !== undefined
          ? scaledToDecimalString(parseMoneyToScaled(input.amount))
          : existing.amount,
      currency: input.currency ? normalizeCurrency(input.currency) : existing.currency,
      period: input.period ?? existing.period,
      startDate,
      endDate,
      alertThreshold: input.alertThreshold ?? existing.alertThreshold,
    },
  });
  return { id: budgetId };
}

export async function deleteBudget(
  workspaceId: string,
  ownerUserId: string,
  budgetId: string,
  requestId?: string,
) {
  const existing = await db.budget.findFirst({
    where: { id: budgetId, workspaceId, ownerUserId },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Budget not found.", 404);
  }
  await db.budget.delete({ where: { id: budgetId } });
  await recordAuditEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: "finance.budget.deleted",
    entityType: "budget",
    entityId: budgetId,
    result: "SUCCESS",
    requestId,
  });
}

// =============================================================================
// Subscriptions (private to ownerUserId, manual cancellation tracking only)
// =============================================================================

export async function listSubscriptions(workspaceId: string, ownerUserId: string) {
  const now = new Date();
  const rows = await db.subscription.findMany({
    where: { workspaceId, ownerUserId },
    include: { category: { select: { id: true, name: true, color: true } } },
    orderBy: [{ status: "asc" }, { nextBillingAt: "asc" }],
  });

  const monthlyTotalsScaled = new Map<string, bigint>();
  const items = rows.map((s) => {
    const amountScaled = toScaledMoney(s.amount);
    const monthlyScaled = computeMonthlyEquivalentScaled(amountScaled, s.billingFrequency);
    if (s.status === "ACTIVE" || s.status === "CANCELLATION_PENDING") {
      monthlyTotalsScaled.set(
        s.currency,
        (monthlyTotalsScaled.get(s.currency) ?? 0n) + monthlyScaled,
      );
    }
    return {
      id: s.id,
      name: s.name,
      categoryId: s.categoryId,
      categoryName: s.category?.name ?? null,
      amount: scaledToDisplayDecimal(amountScaled),
      monthlyEquivalent: scaledToDisplayDecimal(monthlyScaled),
      currency: s.currency,
      billingFrequency: s.billingFrequency,
      nextBillingAt: s.nextBillingAt.toISOString(),
      nextBillingDate: s.nextBillingAt.toISOString().slice(0, 10),
      daysUntil: daysUntilUtc(s.nextBillingAt, now),
      status: s.status,
      cancellationUrl: sanitizeOptionalHttpUrl(s.cancellationUrl),
      reminderDaysBefore: s.reminderDaysBefore,
      reminderEnabled: s.reminderEnabled,
      notes: s.notes,
    };
  });

  const monthlyTotalsByCurrency = Array.from(monthlyTotalsScaled.entries()).map(
    ([currency, scaled]) => ({
      currency,
      monthlyTotal: scaledToDisplayDecimal(scaled),
      yearlyProjection: scaledToDisplayDecimal(mulDivMoney(scaled, 12n, 1n)),
    }),
  );

  return { items, monthlyTotalsByCurrency };
}

export async function createSubscription(
  workspaceId: string,
  ownerUserId: string,
  input: {
    categoryId?: string | null;
    name: string;
    amount: string;
    currency: string;
    billingFrequency: BillingFrequency;
    nextBillingAt: string;
    status: SubscriptionStatus;
    cancellationUrl?: string | null;
    reminderDaysBefore: number;
    reminderEnabled: boolean;
    notes?: string | null;
  },
) {
  await assertCategoryInWorkspace(workspaceId, input.categoryId);
  const created = await db.subscription.create({
    data: {
      workspaceId,
      ownerUserId,
      categoryId: input.categoryId ?? null,
      name: input.name,
      amount: scaledToDecimalString(parseMoneyToScaled(input.amount)),
      currency: normalizeCurrency(input.currency),
      billingFrequency: input.billingFrequency,
      nextBillingAt: parseDateInput(input.nextBillingAt),
      status: input.status,
      cancellationUrl: sanitizeOptionalHttpUrl(input.cancellationUrl),
      reminderDaysBefore: input.reminderDaysBefore,
      reminderEnabled: input.reminderEnabled,
      notes: input.notes?.trim() || null,
    },
  });
  return { id: created.id };
}

export async function updateSubscription(
  workspaceId: string,
  ownerUserId: string,
  subscriptionId: string,
  input: {
    categoryId?: string | null;
    name?: string;
    amount?: string;
    currency?: string;
    billingFrequency?: BillingFrequency;
    nextBillingAt?: string;
    status?: SubscriptionStatus;
    cancellationUrl?: string | null;
    reminderDaysBefore?: number;
    reminderEnabled?: boolean;
    notes?: string | null;
  },
  requestId?: string,
) {
  const existing = await db.subscription.findFirst({
    where: { id: subscriptionId, workspaceId, ownerUserId },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Subscription not found.", 404);
  }
  if (input.categoryId !== undefined) {
    await assertCategoryInWorkspace(workspaceId, input.categoryId);
  }
  await db.subscription.update({
    where: { id: subscriptionId },
    data: {
      categoryId: input.categoryId !== undefined ? input.categoryId : existing.categoryId,
      name: input.name ?? existing.name,
      amount:
        input.amount !== undefined
          ? scaledToDecimalString(parseMoneyToScaled(input.amount))
          : existing.amount,
      currency: input.currency ? normalizeCurrency(input.currency) : existing.currency,
      billingFrequency: input.billingFrequency ?? existing.billingFrequency,
      nextBillingAt: input.nextBillingAt
        ? parseDateInput(input.nextBillingAt)
        : existing.nextBillingAt,
      status: input.status ?? existing.status,
      cancellationUrl:
        input.cancellationUrl !== undefined
          ? sanitizeOptionalHttpUrl(input.cancellationUrl)
          : existing.cancellationUrl,
      reminderDaysBefore: input.reminderDaysBefore ?? existing.reminderDaysBefore,
      reminderEnabled: input.reminderEnabled ?? existing.reminderEnabled,
      notes: input.notes !== undefined ? input.notes?.trim() || null : existing.notes,
    },
  });
  if (input.status && input.status !== existing.status) {
    await recordAuditEvent({
      workspaceId,
      actorUserId: ownerUserId,
      action: "finance.subscription.status_changed",
      entityType: "subscription",
      entityId: subscriptionId,
      result: "SUCCESS",
      requestId,
      metadata: { from: existing.status, to: input.status, manualTracking: true },
    });
  }
  return { id: subscriptionId };
}

export async function deleteSubscription(
  workspaceId: string,
  ownerUserId: string,
  subscriptionId: string,
  requestId?: string,
) {
  const existing = await db.subscription.findFirst({
    where: { id: subscriptionId, workspaceId, ownerUserId },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Subscription not found.", 404);
  }
  await db.subscription.delete({ where: { id: subscriptionId } });
  await recordAuditEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: "finance.subscription.deleted",
    entityType: "subscription",
    entityId: subscriptionId,
    result: "SUCCESS",
    requestId,
  });
}

// =============================================================================
// Savings Goals & Contributions (private to ownerUserId, exact Decimal math)
// =============================================================================

export async function listSavingsGoals(workspaceId: string, ownerUserId: string) {
  const goals = await db.savingsGoal.findMany({
    where: { workspaceId, ownerUserId },
    include: {
      contributions: {
        orderBy: { occurredAt: "desc" },
        take: 25,
      },
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });

  return goals.map((g) => {
    const targetScaled = toScaledMoney(g.targetAmount);
    const currentScaled = toScaledMoney(g.currentAmount);
    const remainingScaled =
      targetScaled > currentScaled ? subMoney(targetScaled, currentScaled) : 0n;
    return {
      id: g.id,
      title: g.title,
      targetAmount: scaledToDisplayDecimal(targetScaled),
      currentAmount: scaledToDisplayDecimal(currentScaled),
      remainingAmount: scaledToDisplayDecimal(remainingScaled),
      currency: g.currency,
      targetDate: g.targetDate ? g.targetDate.toISOString().slice(0, 10) : null,
      status: g.status,
      notes: g.notes,
      percent: Math.min(100, percentOfMoney(currentScaled, targetScaled)),
      contributions: g.contributions.map((c) => ({
        id: c.id,
        amount: scaledToDisplayDecimal(toScaledMoney(c.amount)),
        occurredDate: c.occurredAt.toISOString().slice(0, 10),
        note: c.note,
      })),
    };
  });
}

export async function createSavingsGoal(
  workspaceId: string,
  ownerUserId: string,
  input: {
    title: string;
    targetAmount: string;
    currency: string;
    targetDate?: string | null;
    notes?: string | null;
  },
) {
  const created = await db.savingsGoal.create({
    data: {
      workspaceId,
      ownerUserId,
      title: input.title,
      targetAmount: scaledToDecimalString(parseMoneyToScaled(input.targetAmount)),
      currentAmount: "0.0000",
      currency: normalizeCurrency(input.currency),
      targetDate: input.targetDate ? parseDateInput(input.targetDate) : null,
      notes: input.notes?.trim() || null,
    },
  });
  return { id: created.id };
}

export async function updateSavingsGoal(
  workspaceId: string,
  ownerUserId: string,
  goalId: string,
  input: {
    title?: string;
    targetAmount?: string;
    currency?: string;
    targetDate?: string | null;
    status?: SavingsGoalStatus;
    notes?: string | null;
  },
) {
  const existing = await db.savingsGoal.findFirst({
    where: { id: goalId, workspaceId, ownerUserId },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Savings goal not found.", 404);
  }
  await db.savingsGoal.update({
    where: { id: goalId },
    data: {
      title: input.title ?? existing.title,
      targetAmount:
        input.targetAmount !== undefined
          ? scaledToDecimalString(parseMoneyToScaled(input.targetAmount))
          : existing.targetAmount,
      currency: input.currency ? normalizeCurrency(input.currency) : existing.currency,
      targetDate:
        input.targetDate !== undefined
          ? input.targetDate
            ? parseDateInput(input.targetDate)
            : null
          : existing.targetDate,
      status: input.status ?? existing.status,
      notes: input.notes !== undefined ? input.notes?.trim() || null : existing.notes,
    },
  });
  return { id: goalId };
}

export async function deleteSavingsGoal(
  workspaceId: string,
  ownerUserId: string,
  goalId: string,
  requestId?: string,
) {
  const existing = await db.savingsGoal.findFirst({
    where: { id: goalId, workspaceId, ownerUserId },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Savings goal not found.", 404);
  }
  await db.savingsGoal.delete({ where: { id: goalId } });
  await recordAuditEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: "finance.savings_goal.deleted",
    entityType: "savings_goal",
    entityId: goalId,
    result: "SUCCESS",
    requestId,
  });
}

export async function addSavingsContribution(
  workspaceId: string,
  ownerUserId: string,
  goalId: string,
  input: { amount: string; occurredAt?: string; note?: string | null },
) {
  const contributionScaled = parseMoneyToScaled(input.amount);
  if (contributionScaled <= 0n) {
    throw new AppError("VALIDATION_ERROR", "Contribution amount must be positive.", 400);
  }

  return db.$transaction(async (tx) => {
    const goal = await tx.savingsGoal.findFirst({
      where: { id: goalId, workspaceId, ownerUserId },
    });
    if (!goal) {
      throw new AppError("NOT_FOUND", "Savings goal not found.", 404);
    }

    const contribution = await tx.savingsContribution.create({
      data: {
        savingsGoalId: goalId,
        workspaceId,
        ownerUserId,
        amount: scaledToDecimalString(contributionScaled),
        occurredAt: input.occurredAt ? parseDateInput(input.occurredAt) : new Date(),
        note: input.note?.trim() || null,
      },
    });

    const nextAmountScaled = addMoney(toScaledMoney(goal.currentAmount), contributionScaled);
    const targetScaled = toScaledMoney(goal.targetAmount);
    const nextStatus: SavingsGoalStatus =
      goal.status === "ACTIVE" && nextAmountScaled >= targetScaled ? "COMPLETED" : goal.status;

    await tx.savingsGoal.update({
      where: { id: goalId },
      data: {
        currentAmount: scaledToDecimalString(nextAmountScaled),
        status: nextStatus,
      },
    });

    return {
      id: contribution.id,
      currentAmount: scaledToDisplayDecimal(nextAmountScaled),
      status: nextStatus,
    };
  });
}

export async function deleteSavingsContribution(
  workspaceId: string,
  ownerUserId: string,
  goalId: string,
  contributionId: string,
) {
  return db.$transaction(async (tx) => {
    const [goal, contribution] = await Promise.all([
      tx.savingsGoal.findFirst({ where: { id: goalId, workspaceId, ownerUserId } }),
      tx.savingsContribution.findFirst({
        where: { id: contributionId, savingsGoalId: goalId, workspaceId, ownerUserId },
      }),
    ]);
    if (!goal || !contribution) {
      throw new AppError("NOT_FOUND", "Savings contribution not found.", 404);
    }
    await tx.savingsContribution.delete({ where: { id: contributionId } });
    const diff = subMoney(toScaledMoney(goal.currentAmount), toScaledMoney(contribution.amount));
    const nextAmountScaled = diff > 0n ? diff : 0n;
    const nextStatus: SavingsGoalStatus =
      goal.status === "COMPLETED" && nextAmountScaled < toScaledMoney(goal.targetAmount)
        ? "ACTIVE"
        : goal.status;
    await tx.savingsGoal.update({
      where: { id: goalId },
      data: { currentAmount: scaledToDecimalString(nextAmountScaled), status: nextStatus },
    });
    return { currentAmount: scaledToDisplayDecimal(nextAmountScaled), status: nextStatus };
  });
}

// =============================================================================
// CSV Import Preview, Transactional Commit & Rollback
// =============================================================================

export async function previewCsvImport(input: {
  workspaceId: string;
  ownerUserId: string;
  fileName: string;
  csvText: string;
  defaultCurrency: string;
  accountId?: string | null;
  mapping?: CsvColumnMapping;
}) {
  await assertAccountOwned(input.workspaceId, input.ownerUserId, input.accountId);
  const parsed = parseCsv(input.csvText);
  if (parsed.headers.length === 0) {
    throw new AppError("VALIDATION_ERROR", "CSV appears to be empty.", 400);
  }
  const suggestedMapping = suggestColumnMapping(parsed.headers);
  const activeMapping =
    input.mapping ??
    (suggestedMapping.date && suggestedMapping.amount
      ? {
          date: suggestedMapping.date,
          amount: suggestedMapping.amount,
          type: suggestedMapping.type,
          currency: suggestedMapping.currency,
          merchant: suggestedMapping.merchant,
          description: suggestedMapping.description,
          category: suggestedMapping.category,
        }
      : null);

  if (!activeMapping) {
    return {
      headers: parsed.headers,
      suggestedMapping,
      activeMapping: null,
      truncated: parsed.truncated,
      totalRows: parsed.rows.length,
      validCount: 0,
      duplicateCount: 0,
      errorCount: 0,
      rows: [],
    };
  }

  const normalized = normalizeCsvRows({
    rows: parsed.rows,
    mapping: activeMapping,
    defaultCurrency: normalizeCurrency(input.defaultCurrency),
    workspaceId: input.workspaceId,
    ownerUserId: input.ownerUserId,
  });

  const hashes = normalized.filter((r) => !r.error && r.dedupeHash).map((r) => r.dedupeHash);
  const existingMatches =
    hashes.length > 0
      ? await db.transaction.findMany({
          where: {
            workspaceId: input.workspaceId,
            ownerUserId: input.ownerUserId,
            dedupeHash: { in: hashes },
          },
          select: { dedupeHash: true },
        })
      : [];
  const existingHashSet = new Set(existingMatches.map((m) => m.dedupeHash).filter(Boolean));
  const seenInCsv = new Set<string>();

  let validCount = 0;
  let duplicateCount = 0;
  let errorCount = 0;

  const previewRows = normalized.map((row) => {
    if (row.error) {
      errorCount++;
      return {
        rowNumber: row.rowNumber,
        occurredDate: row.occurredDate,
        type: row.type,
        amount: scaledToDisplayDecimal(row.amountScaled),
        currency: row.currency,
        merchant: row.merchant,
        description: row.description,
        categoryName: row.categoryName,
        isDuplicate: false,
        duplicateReason: null as string | null,
        error: row.error,
      };
    }

    const existsDb = existingHashSet.has(row.dedupeHash);
    const existsFile = seenInCsv.has(row.dedupeHash);
    seenInCsv.add(row.dedupeHash);
    const isDuplicate = existsDb || existsFile;
    if (isDuplicate) duplicateCount++;
    else validCount++;

    return {
      rowNumber: row.rowNumber,
      occurredDate: row.occurredDate,
      type: row.type,
      amount: scaledToDisplayDecimal(row.amountScaled),
      currency: row.currency,
      merchant: row.merchant,
      description: row.description,
      categoryName: row.categoryName,
      isDuplicate,
      duplicateReason: existsDb
        ? "Matches existing transaction"
        : existsFile
          ? "Duplicate row in CSV"
          : null,
      error: null,
    };
  });

  return {
    headers: parsed.headers,
    suggestedMapping,
    activeMapping,
    truncated: parsed.truncated,
    totalRows: parsed.rows.length,
    validCount,
    duplicateCount,
    errorCount,
    rows: previewRows.slice(0, 200),
  };
}

export async function commitCsvImport(input: {
  workspaceId: string;
  ownerUserId: string;
  fileName: string;
  csvText: string;
  defaultCurrency: string;
  accountId?: string | null;
  mapping: CsvColumnMapping;
  skipDuplicates: boolean;
  requestId?: string;
}) {
  await Promise.all([
    ensureDefaultFinanceCategories(input.workspaceId),
    assertAccountOwned(input.workspaceId, input.ownerUserId, input.accountId),
  ]);

  const parsed = parseCsv(input.csvText);
  if (parsed.rows.length === 0) {
    throw new AppError("VALIDATION_ERROR", "No data rows found in CSV.", 400);
  }
  const currency = normalizeCurrency(input.defaultCurrency);
  const normalized = normalizeCsvRows({
    rows: parsed.rows,
    mapping: input.mapping,
    defaultCurrency: currency,
    workspaceId: input.workspaceId,
    ownerUserId: input.ownerUserId,
  });

  const validRows = normalized.filter((r) => !r.error);
  const errorCount = normalized.length - validRows.length;

  const result = await db.$transaction(async (tx) => {
    const categories = await tx.financeCategory.findMany({
      where: { workspaceId: input.workspaceId },
      select: { id: true, name: true, type: true },
    });
    const categoryLookup = new Map<string, string>();
    for (const c of categories) {
      categoryLookup.set(`${c.type}:${c.name.toLowerCase()}`, c.id);
    }

    const hashes = validRows.map((r) => r.dedupeHash);
    const existingMatches =
      input.skipDuplicates && hashes.length > 0
        ? await tx.transaction.findMany({
            where: {
              workspaceId: input.workspaceId,
              ownerUserId: input.ownerUserId,
              dedupeHash: { in: hashes },
            },
            select: { dedupeHash: true },
          })
        : [];
    const existingHashSet = new Set(existingMatches.map((m) => m.dedupeHash).filter(Boolean));
    const seenInCsv = new Set<string>();

    const toInsert = validRows.filter((row) => {
      if (!input.skipDuplicates) return true;
      if (existingHashSet.has(row.dedupeHash) || seenInCsv.has(row.dedupeHash)) return false;
      seenInCsv.add(row.dedupeHash);
      return true;
    });

    const skippedCount = normalized.length - toInsert.length;

    const batch = await tx.importBatch.create({
      data: {
        workspaceId: input.workspaceId,
        ownerUserId: input.ownerUserId,
        fileName: input.fileName.slice(0, 160),
        rowCount: normalized.length,
        importedCount: toInsert.length,
        skippedCount,
        currency,
      },
    });

    if (toInsert.length > 0) {
      await tx.transaction.createMany({
        data: toInsert.map((r) => ({
          workspaceId: input.workspaceId,
          ownerUserId: input.ownerUserId,
          accountId: input.accountId ?? null,
          categoryId: r.categoryName
            ? (categoryLookup.get(`${r.type}:${r.categoryName.toLowerCase()}`) ?? null)
            : null,
          importBatchId: batch.id,
          type: r.type,
          amount: r.amountDecimal,
          currency: r.currency,
          merchant: r.merchant,
          description: r.description,
          occurredAt: r.occurredAt,
          source: "CSV",
          dedupeHash: r.dedupeHash,
        })),
      });
    }

    return {
      batchId: batch.id,
      fileName: batch.fileName,
      rowCount: batch.rowCount,
      importedCount: toInsert.length,
      skippedCount,
      errorCount,
    };
  });

  await recordAuditEvent({
    workspaceId: input.workspaceId,
    actorUserId: input.ownerUserId,
    action: "finance.csv_import.committed",
    entityType: "import_batch",
    entityId: result.batchId,
    result: "SUCCESS",
    requestId: input.requestId,
    metadata: {
      rowCount: result.rowCount,
      importedCount: result.importedCount,
      skippedCount: result.skippedCount,
    },
  });

  return result;
}

export async function listImportBatches(workspaceId: string, ownerUserId: string) {
  const batches = await db.importBatch.findMany({
    where: { workspaceId, ownerUserId },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  return batches.map((b) => ({
    id: b.id,
    fileName: b.fileName,
    rowCount: b.rowCount,
    importedCount: b.importedCount,
    skippedCount: b.skippedCount,
    currency: b.currency,
    createdAt: b.createdAt.toISOString(),
  }));
}

export async function rollbackImportBatch(
  workspaceId: string,
  ownerUserId: string,
  batchId: string,
  requestId?: string,
) {
  const deleted = await db.$transaction(async (tx) => {
    const batch = await tx.importBatch.findFirst({
      where: { id: batchId, workspaceId, ownerUserId },
    });
    if (!batch) {
      throw new AppError("NOT_FOUND", "Import batch not found.", 404);
    }
    const delTxns = await tx.transaction.deleteMany({
      where: { workspaceId, ownerUserId, importBatchId: batchId },
    });
    await tx.importBatch.delete({ where: { id: batchId } });
    return { deletedTransactions: delTxns.count, fileName: batch.fileName };
  });

  await recordAuditEvent({
    workspaceId,
    actorUserId: ownerUserId,
    action: "finance.csv_import.rolled_back",
    entityType: "import_batch",
    entityId: batchId,
    result: "SUCCESS",
    requestId,
    metadata: { deletedTransactions: deleted.deletedTransactions },
  });

  return deleted;
}

// =============================================================================
// Summary & Export
// =============================================================================

export async function getFinanceSummary(input: {
  workspaceId: string;
  ownerUserId: string;
  month?: string; // YYYY-MM
}) {
  await ensureDefaultFinanceCategories(input.workspaceId);
  const now = new Date();
  const refMatch = input.month && /^\d{4}-\d{2}$/.exec(input.month);
  const refYear = refMatch ? Number(input.month!.slice(0, 4)) : now.getUTCFullYear();
  const refMonthIdx = refMatch ? Number(input.month!.slice(5, 7)) - 1 : now.getUTCMonth();
  const refDate = new Date(Date.UTC(refYear, refMonthIdx, 15));
  const monthStart = new Date(Date.UTC(refYear, refMonthIdx, 1));
  const monthEnd = new Date(Date.UTC(refYear, refMonthIdx + 1, 1));

  const [monthTxns, accounts, budgets, subscriptionsResult, savingsGoals] = await Promise.all([
    db.transaction.findMany({
      where: {
        workspaceId: input.workspaceId,
        ownerUserId: input.ownerUserId,
        occurredAt: { gte: monthStart, lt: monthEnd },
      },
      include: { category: { select: { id: true, name: true, color: true } } },
    }),
    listAccounts(input.workspaceId, input.ownerUserId),
    listBudgets(input.workspaceId, input.ownerUserId, refDate),
    listSubscriptions(input.workspaceId, input.ownerUserId),
    listSavingsGoals(input.workspaceId, input.ownerUserId),
  ]);

  const totalsByCurrency = new Map<
    string,
    { income: bigint[]; expense: bigint[]; transfer: bigint[] }
  >();
  const categoryBreakdown = new Map<
    string,
    { currency: string; categoryName: string; color: string | null; total: bigint }
  >();

  for (const t of monthTxns) {
    let bucket = totalsByCurrency.get(t.currency);
    if (!bucket) {
      bucket = { income: [], expense: [], transfer: [] };
      totalsByCurrency.set(t.currency, bucket);
    }
    const amt = toScaledMoney(t.amount);
    if (t.type === "INCOME") bucket.income.push(amt);
    else if (t.type === "EXPENSE") {
      bucket.expense.push(amt);
      const key = `${t.currency}:${t.category?.name ?? "Uncategorized"}`;
      const prev = categoryBreakdown.get(key);
      categoryBreakdown.set(key, {
        currency: t.currency,
        categoryName: t.category?.name ?? "Uncategorized",
        color: t.category?.color ?? null,
        total: (prev?.total ?? 0n) + amt,
      });
    } else bucket.transfer.push(amt);
  }

  const currencySummaries = Array.from(totalsByCurrency.entries()).map(([currency, b]) => {
    const inc = sumMoney(b.income);
    const exp = sumMoney(b.expense);
    const xfer = sumMoney(b.transfer);
    const net = subMoney(inc, exp);
    return {
      currency,
      income: scaledToDisplayDecimal(inc),
      expense: scaledToDisplayDecimal(exp),
      transfer: scaledToDisplayDecimal(xfer),
      net: scaledToDisplayDecimal(net),
    };
  });

  const upcomingRenewals = subscriptionsResult.items.filter(
    (s) =>
      (s.status === "ACTIVE" || s.status === "CANCELLATION_PENDING") &&
      s.daysUntil >= 0 &&
      s.daysUntil <= 30,
  );

  const budgetAlerts = budgets.filter((b) => b.status === "WARNING" || b.status === "EXCEEDED");

  return {
    month: `${refYear}-${String(refMonthIdx + 1).padStart(2, "0")}`,
    balanceDisclaimer:
      "Recorded totals calculated from your manual and imported entries — not synced with a bank.",
    currencySummaries,
    expenseByCategory: Array.from(categoryBreakdown.values())
      .sort((a, b) => (b.total > a.total ? 1 : b.total < a.total ? -1 : 0))
      .map((entry) => ({
        currency: entry.currency,
        categoryName: entry.categoryName,
        color: entry.color,
        amount: scaledToDisplayDecimal(entry.total),
      })),
    accounts,
    budgets,
    budgetAlerts,
    subscriptions: subscriptionsResult.items,
    monthlySubscriptionTotals: subscriptionsResult.monthlyTotalsByCurrency,
    upcomingRenewals,
    savingsGoals,
  };
}

export async function exportTransactions(input: {
  workspaceId: string;
  ownerUserId: string;
  format: "csv" | "json";
  from?: Date;
  to?: Date;
  currency?: string;
}) {
  const result = await listTransactions({
    workspaceId: input.workspaceId,
    ownerUserId: input.ownerUserId,
    from: input.from,
    to: input.to,
    currency: input.currency,
    limit: 200,
  });

  // Load remaining pages up to 10,000 rows safely
  const all = [...result.items];
  let cursor = result.nextCursor;
  while (cursor && all.length < 10_000) {
    const next = await listTransactions({
      workspaceId: input.workspaceId,
      ownerUserId: input.ownerUserId,
      from: input.from,
      to: input.to,
      currency: input.currency,
      cursor,
      limit: 200,
    });
    all.push(...next.items);
    cursor = next.nextCursor;
  }

  if (input.format === "json") {
    return {
      contentType: "application/json; charset=utf-8",
      fileName: "nexus-transactions.json",
      body: JSON.stringify(
        { exportedAt: new Date().toISOString(), count: all.length, transactions: all },
        null,
        2,
      ),
    };
  }

  const header = [
    "date",
    "type",
    "amount",
    "currency",
    "category",
    "account",
    "merchant",
    "description",
    "source",
  ].join(",");

  const lines = all.map((t) =>
    [
      escapeCsvCell(t.occurredDate),
      escapeCsvCell(t.type),
      escapeCsvCell(t.amount),
      escapeCsvCell(t.currency),
      escapeCsvCell(t.categoryName ?? ""),
      escapeCsvCell(t.accountName ?? ""),
      escapeCsvCell(t.merchant ?? ""),
      escapeCsvCell(t.description ?? ""),
      escapeCsvCell(t.source),
    ].join(","),
  );

  return {
    contentType: "text/csv; charset=utf-8",
    fileName: "nexus-transactions.csv",
    body: [header, ...lines].join("\r\n"),
  };
}
