import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import {
  addSavingsContribution,
  commitCsvImport,
  createAccount,
  createBudget,
  createSavingsGoal,
  createSubscription,
  createTransaction,
  deleteCategory,
  deleteSavingsContribution,
  deleteTransaction,
  exportTransactions,
  getFinanceSummary,
  getTransactionById,
  listAccounts,
  listCategories,
  listTransactions,
  previewCsvImport,
  rollbackImportBatch,
  updateSubscription,
} from "@/domains/finance/service";

describe("Phase B1 Finance core, decimal precision, CSV rollback & privacy isolation (live PostgreSQL)", () => {
  const suffix = randomUUID().slice(0, 8);
  let userAId = "";
  let userBId = "";
  let wsAId = "";
  let wsBId = "";
  let sharedWsId = "";

  beforeAll(async () => {
    const [uA, uB] = await Promise.all([
      db.user.create({ data: { email: `b1-a-${suffix}@test.local`, name: "B1 Alpha" } }),
      db.user.create({ data: { email: `b1-b-${suffix}@test.local`, name: "B1 Beta" } }),
    ]);
    userAId = uA.id;
    userBId = uB.id;
    wsAId = (await ensureUserBootstrapped({ userId: userAId, name: uA.name, email: uA.email }))
      .personalWorkspaceId;
    wsBId = (await ensureUserBootstrapped({ userId: userBId, name: uB.name, email: uB.email }))
      .personalWorkspaceId;

    // Also create a SHARED workspace containing BOTH User A and User B to verify private-by-default isolation
    const shared = await db.workspace.create({
      data: {
        name: `Shared B1 ${suffix}`,
        slug: `shared-b1-${suffix}`,
        type: "SHARED",
        ownerUserId: userAId,
        members: {
          create: [
            { userId: userAId, role: "OWNER", status: "ACTIVE" },
            { userId: userBId, role: "MEMBER", status: "ACTIVE" },
          ],
        },
      },
    });
    sharedWsId = shared.id;
  });

  afterAll(async () => {
    const ids = [userAId, userBId].filter(Boolean);
    if (ids.length > 0) {
      await db.auditLog.deleteMany({ where: { actorUserId: { in: ids } } });
      await db.activityEvent.deleteMany({ where: { actorUserId: { in: ids } } });
      await db.workspace.deleteMany({ where: { ownerUserId: { in: ids } } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
    }
    await db.$disconnect();
  });

  it("seeds system categories safely and tracks exact recorded account balances and decimals", async () => {
    const cats = await listCategories(wsAId);
    expect(cats.length).toBeGreaterThanOrEqual(10);
    const groceries = cats.find((c) => c.name === "Groceries")!;
    await expect(deleteCategory(wsAId, groceries.id)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });

    const acc = await createAccount(wsAId, userAId, {
      name: "Checking",
      type: "CHECKING",
      currency: "USD",
      openingBalance: "100.00",
    });

    await createTransaction(wsAId, userAId, {
      accountId: acc.id,
      type: "INCOME",
      amount: "0.10",
      currency: "USD",
      merchant: "Interest",
      occurredAt: "2026-12-10",
    });
    await createTransaction(wsAId, userAId, {
      accountId: acc.id,
      type: "INCOME",
      amount: "0.20",
      currency: "USD",
      merchant: "Cashback",
      occurredAt: "2026-12-11",
    });
    await createTransaction(wsAId, userAId, {
      accountId: acc.id,
      categoryId: groceries.id,
      type: "EXPENSE",
      amount: "50.00",
      currency: "USD",
      merchant: "=FormulaStore",
      occurredAt: "2026-12-12",
    });

    const accounts = await listAccounts(wsAId, userAId);
    expect(accounts.find((a) => a.id === acc.id)?.recordedBalance).toBe("50.30");

    // Verify CSV formula injection is neutralized on export
    const exported = await exportTransactions({
      workspaceId: wsAId,
      ownerUserId: userAId,
      format: "csv",
    });
    expect(exported.body).toContain("'=FormulaStore");
  });

  it("evaluates budgets with historical comparison and tracks savings goal contributions atomically", async () => {
    const cats = await listCategories(wsAId);
    const groceries = cats.find((c) => c.name === "Groceries")!;

    // Previous month expense (November)
    await createTransaction(wsAId, userAId, {
      categoryId: groceries.id,
      type: "EXPENSE",
      amount: "30.00",
      currency: "USD",
      merchant: "Prev Market",
      occurredAt: "2026-11-15",
    });

    await createBudget(wsAId, userAId, {
      categoryId: groceries.id,
      name: "Groceries Monthly",
      amount: "60.00",
      currency: "USD",
      period: "MONTHLY",
      startDate: "2026-12-01",
      alertThreshold: 80,
    });

    const summary = await getFinanceSummary({
      workspaceId: wsAId,
      ownerUserId: userAId,
      month: "2026-12",
    });
    const budget = summary.budgets.find((b) => b.name === "Groceries Monthly")!;
    expect(budget.spent).toBe("50.00");
    expect(budget.previousSpent).toBe("30.00");
    expect(budget.deltaVsPrevious).toBe("20.00");
    expect(budget.status).toBe("WARNING");

    // Savings goal deposit auto-completes; reversal restores ACTIVE
    const goal = await createSavingsGoal(wsAId, userAId, {
      title: "Travel Reserve",
      targetAmount: "100.00",
      currency: "USD",
    });
    const dep = await addSavingsContribution(wsAId, userAId, goal.id, { amount: "100.00" });
    expect(dep.status).toBe("COMPLETED");
    const reversed = await deleteSavingsContribution(wsAId, userAId, goal.id, dep.id);
    expect(reversed.currentAmount).toBe("0.00");
    expect(reversed.status).toBe("ACTIVE");
  });

  it("previews CSV duplicates, commits transactionally, and rolls back cleanly", async () => {
    const csv = [
      "date,amount,merchant,description",
      "2026-12-20,-24.99,Bookshop,Novel",
      "2026-12-20,-24.99,Bookshop,Novel",
      "2026-12-21,-5.50,Cafe,Espresso",
    ].join("\n");

    const preview = await previewCsvImport({
      workspaceId: wsAId,
      ownerUserId: userAId,
      fileName: "december.csv",
      csvText: csv,
      defaultCurrency: "USD",
    });
    expect(preview.validCount).toBe(2);
    expect(preview.duplicateCount).toBe(1);

    const committed = await commitCsvImport({
      workspaceId: wsAId,
      ownerUserId: userAId,
      fileName: "december.csv",
      csvText: csv,
      defaultCurrency: "USD",
      mapping: preview.activeMapping!,
      skipDuplicates: true,
    });
    expect(committed.importedCount).toBe(2);
    expect(committed.skippedCount).toBe(1);

    // Re-importing same CSV skips everything
    const previewAgain = await previewCsvImport({
      workspaceId: wsAId,
      ownerUserId: userAId,
      fileName: "december.csv",
      csvText: csv,
      defaultCurrency: "USD",
    });
    expect(previewAgain.validCount).toBe(0);
    expect(previewAgain.duplicateCount).toBe(3);

    // Rollback deletes the 2 imported rows atomically
    const rolled = await rollbackImportBatch(wsAId, userAId, committed.batchId);
    expect(rolled.deletedTransactions).toBe(2);
  });

  it("enforces strict cross-tenant and same-workspace owner privacy isolation", async () => {
    const txA = await createTransaction(sharedWsId, userAId, {
      type: "INCOME",
      amount: "999.00",
      currency: "USD",
      merchant: "Private Payroll",
      occurredAt: "2026-12-15",
    });
    const subA = await createSubscription(sharedWsId, userAId, {
      name: "Private Cloud",
      amount: "19.99",
      currency: "USD",
      billingFrequency: "MONTHLY",
      nextBillingAt: "2027-01-05",
      status: "ACTIVE",
      reminderDaysBefore: 3,
      reminderEnabled: true,
    });

    // User B in their OWN workspace cannot see or touch User A's records
    const bOwn = await listTransactions({ workspaceId: wsBId, ownerUserId: userBId });
    expect(bOwn.items).toHaveLength(0);
    await expect(getTransactionById(wsBId, userBId, txA.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    // User B even inside the SAME SHARED workspace cannot see, update, or delete User A's private records
    const bShared = await listTransactions({ workspaceId: sharedWsId, ownerUserId: userBId });
    expect(bShared.items).toHaveLength(0);
    await expect(getTransactionById(sharedWsId, userBId, txA.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(deleteTransaction(sharedWsId, userBId, txA.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      updateSubscription(sharedWsId, userBId, subA.id, { status: "CANCELLED" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
