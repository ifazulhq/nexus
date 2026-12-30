export interface FinanceCategoryDto {
  id: string;
  name: string;
  type: "INCOME" | "EXPENSE" | "TRANSFER";
  icon: string | null;
  color: string | null;
  isSystem: boolean;
}

export interface FinancialAccountDto {
  id: string;
  name: string;
  type: "CHECKING" | "SAVINGS" | "CREDIT_CARD" | "CASH" | "INVESTMENT" | "OTHER";
  currency: string;
  openingBalance: string;
  recordedBalance: string;
  transferVolume: string;
  isArchived: boolean;
  createdAt: string;
}

export interface TransactionDto {
  id: string;
  accountId: string | null;
  accountName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  categoryColor: string | null;
  importBatchId: string | null;
  type: "INCOME" | "EXPENSE" | "TRANSFER";
  amount: string;
  currency: string;
  merchant: string | null;
  description: string | null;
  occurredAt: string;
  occurredDate: string;
  source: "MANUAL" | "CSV" | "OCR" | "INTEGRATION";
}

export interface BudgetDto {
  id: string;
  name: string;
  categoryId: string | null;
  categoryName: string;
  categoryColor: string | null;
  currency: string;
  period: "WEEKLY" | "MONTHLY" | "YEARLY" | "CUSTOM";
  startDate: string;
  endDate: string | null;
  alertThreshold: number;
  amount: string;
  spent: string;
  previousSpent: string;
  remaining: string;
  deltaVsPrevious: string;
  percentUsed: number;
  status: "ON_TRACK" | "WARNING" | "EXCEEDED";
  windowStart: string;
  windowEnd: string;
}

export interface SubscriptionDto {
  id: string;
  name: string;
  categoryId: string | null;
  categoryName: string | null;
  amount: string;
  monthlyEquivalent: string;
  currency: string;
  billingFrequency: "WEEKLY" | "MONTHLY" | "QUARTERLY" | "YEARLY";
  nextBillingAt: string;
  nextBillingDate: string;
  daysUntil: number;
  status: "ACTIVE" | "PAUSED" | "CANCELLATION_PENDING" | "CANCELLED";
  cancellationUrl: string | null;
  reminderDaysBefore: number;
  reminderEnabled: boolean;
  notes: string | null;
}

export interface SavingsGoalDto {
  id: string;
  title: string;
  targetAmount: string;
  currentAmount: string;
  remainingAmount: string;
  currency: string;
  targetDate: string | null;
  status: "ACTIVE" | "COMPLETED" | "PAUSED" | "ARCHIVED";
  notes: string | null;
  percent: number;
  contributions: Array<{
    id: string;
    amount: string;
    occurredDate: string;
    note: string | null;
  }>;
}

export interface ImportBatchDto {
  id: string;
  fileName: string;
  rowCount: number;
  importedCount: number;
  skippedCount: number;
  currency: string;
  createdAt: string;
}

export interface FinanceSummaryDto {
  month: string;
  balanceDisclaimer: string;
  currencySummaries: Array<{
    currency: string;
    income: string;
    expense: string;
    transfer: string;
    net: string;
  }>;
  expenseByCategory: Array<{
    currency: string;
    categoryName: string;
    color: string | null;
    amount: string;
  }>;
  accounts: FinancialAccountDto[];
  budgets: BudgetDto[];
  budgetAlerts: BudgetDto[];
  subscriptions: SubscriptionDto[];
  monthlySubscriptionTotals: Array<{
    currency: string;
    monthlyTotal: string;
    yearlyProjection: string;
  }>;
  upcomingRenewals: SubscriptionDto[];
  savingsGoals: SavingsGoalDto[];
}
