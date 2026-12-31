import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { parseMoneyToScaled, scaledToDecimalString } from "@/lib/money";
import type { ObligationCategory, ObligationStatus } from "@prisma/client";

function parseDate(raw: string): Date {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T00:00:00.000Z`) : new Date(raw);
  if (Number.isNaN(d.getTime())) throw new AppError("VALIDATION_ERROR", "Invalid date.", 400);
  return d;
}

export async function listTrips(workspaceId: string) {
  const rows = await db.trip.findMany({
    where: { workspaceId },
    include: {
      itineraryItems: { orderBy: [{ dayNumber: "asc" }, { createdAt: "asc" }] },
      packingItems: { orderBy: { createdAt: "asc" } },
    },
    orderBy: { startDate: "asc" },
    take: 30,
  });
  return rows.map((t) => ({
    id: t.id,
    title: t.title,
    destination: t.destination,
    timezone: t.timezone,
    startDate: t.startDate.toISOString(),
    endDate: t.endDate.toISOString(),
    budgetAmount: t.budgetAmount ? t.budgetAmount.toString() : null,
    currency: t.currency,
    notes: t.notes,
    itineraryItems: t.itineraryItems.map((i) => ({
      id: i.id,
      dayNumber: i.dayNumber,
      title: i.title,
      location: i.location,
      notes: i.notes,
      source: i.source,
    })),
    packingItems: t.packingItems.map((p) => ({
      id: p.id,
      label: p.label,
      packed: p.packed,
    })),
  }));
}

export async function createTrip(
  workspaceId: string,
  ownerUserId: string,
  input: {
    title: string;
    destination: string;
    timezone: string;
    startDate: string;
    endDate: string;
    budgetAmount?: string | null;
    currency: string;
    notes?: string | null;
  },
) {
  const start = parseDate(input.startDate);
  const end = parseDate(input.endDate);
  if (end < start)
    throw new AppError("VALIDATION_ERROR", "End date cannot precede start date.", 400);

  const created = await db.trip.create({
    data: {
      workspaceId,
      ownerUserId,
      title: input.title,
      destination: input.destination,
      timezone: input.timezone,
      startDate: start,
      endDate: end,
      budgetAmount: input.budgetAmount
        ? scaledToDecimalString(parseMoneyToScaled(input.budgetAmount))
        : null,
      currency: input.currency.toUpperCase(),
      notes: input.notes ?? null,
    },
  });
  return {
    id: created.id,
    title: created.title,
    destination: created.destination,
    timezone: created.timezone,
    startDate: created.startDate.toISOString(),
    endDate: created.endDate.toISOString(),
    budgetAmount: created.budgetAmount ? created.budgetAmount.toString() : null,
    currency: created.currency,
    notes: created.notes,
    itineraryItems: [],
    packingItems: [],
  };
}

export async function addItineraryItem(
  workspaceId: string,
  tripId: string,
  input: { dayNumber: number; title: string; location?: string | null; notes?: string | null },
) {
  const trip = await db.trip.findFirst({
    where: { id: tripId, workspaceId },
    select: { id: true },
  });
  if (!trip) throw new AppError("NOT_FOUND", "Trip not found.", 404);
  return db.itineraryItem.create({
    data: {
      tripId,
      dayNumber: input.dayNumber,
      title: input.title,
      location: input.location ?? null,
      notes: input.notes ?? null,
      source: "user_entered",
    },
  });
}

export async function addPackingItem(workspaceId: string, tripId: string, label: string) {
  const trip = await db.trip.findFirst({
    where: { id: tripId, workspaceId },
    select: { id: true },
  });
  if (!trip) throw new AppError("NOT_FOUND", "Trip not found.", 404);
  return db.packingListItem.create({ data: { tripId, label } });
}

export async function togglePackingItem(workspaceId: string, itemId: string, packed: boolean) {
  const item = await db.packingListItem.findFirst({
    where: { id: itemId, trip: { workspaceId } },
    select: { id: true },
  });
  if (!item) throw new AppError("NOT_FOUND", "Packing item not found.", 404);
  return db.packingListItem.update({ where: { id: itemId }, data: { packed } });
}

// Household (workspace-scoped for shared spaces!)
export async function getHouseholdSnapshot(workspaceId: string) {
  const [tasks, groceries, bills, maintenance] = await Promise.all([
    db.householdTask.findMany({
      where: { workspaceId },
      orderBy: [{ completed: "asc" }, { createdAt: "desc" }],
      take: 50,
    }),
    db.groceryItem.findMany({
      where: { workspaceId },
      orderBy: [{ purchased: "asc" }, { createdAt: "desc" }],
      take: 50,
    }),
    db.householdBill.findMany({
      where: { workspaceId },
      orderBy: [{ paid: "asc" }, { dueAt: "asc" }],
      take: 50,
    }),
    db.maintenanceRecord.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);

  return {
    tasks: tasks.map((t) => ({
      ...t,
      dueAt: t.dueAt ? t.dueAt.toISOString() : null,
      createdAt: t.createdAt.toISOString(),
    })),
    groceries: groceries.map((g) => ({ ...g, createdAt: g.createdAt.toISOString() })),
    bills: bills.map((b) => ({
      ...b,
      amount: b.amount.toString(),
      dueAt: b.dueAt.toISOString(),
      paidAt: b.paidAt ? b.paidAt.toISOString() : null,
    })),
    maintenance: maintenance.map((m) => ({
      ...m,
      nextDueAt: m.nextDueAt ? m.nextDueAt.toISOString() : null,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

export async function createHouseholdTask(
  workspaceId: string,
  userId: string,
  input: { title: string; assigneeName?: string | null; dueAt?: string | null },
) {
  const row = await db.householdTask.create({
    data: {
      workspaceId,
      createdByUserId: userId,
      title: input.title,
      assigneeName: input.assigneeName ?? null,
      dueAt: input.dueAt ? parseDate(input.dueAt) : null,
    },
  });
  return {
    ...row,
    dueAt: row.dueAt ? row.dueAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function toggleHouseholdTask(workspaceId: string, id: string, completed: boolean) {
  const existing = await db.householdTask.findFirst({
    where: { id, workspaceId },
    select: { id: true },
  });
  if (!existing) throw new AppError("NOT_FOUND", "Household task not found.", 404);
  return db.householdTask.update({ where: { id }, data: { completed } });
}

export async function createGroceryItem(workspaceId: string, name: string, quantity: string) {
  const row = await db.groceryItem.create({ data: { workspaceId, name, quantity } });
  return { ...row, createdAt: row.createdAt.toISOString() };
}

export async function toggleGroceryItem(workspaceId: string, id: string, purchased: boolean) {
  const existing = await db.groceryItem.findFirst({
    where: { id, workspaceId },
    select: { id: true },
  });
  if (!existing) throw new AppError("NOT_FOUND", "Grocery item not found.", 404);
  return db.groceryItem.update({ where: { id }, data: { purchased } });
}

export async function createHouseholdBill(
  workspaceId: string,
  input: { title: string; amount: string; currency: string; dueAt: string },
) {
  const row = await db.householdBill.create({
    data: {
      workspaceId,
      title: input.title,
      amount: scaledToDecimalString(parseMoneyToScaled(input.amount)),
      currency: input.currency.toUpperCase(),
      dueAt: parseDate(input.dueAt),
    },
  });
  return { ...row, amount: row.amount.toString(), dueAt: row.dueAt.toISOString(), paidAt: null };
}

export async function toggleHouseholdBillPaid(workspaceId: string, id: string, paid: boolean) {
  const existing = await db.householdBill.findFirst({
    where: { id, workspaceId },
    select: { id: true },
  });
  if (!existing) throw new AppError("NOT_FOUND", "Household bill not found.", 404);
  const updated = await db.householdBill.update({
    where: { id },
    data: { paid, paidAt: paid ? new Date() : null },
  });
  return {
    ...updated,
    amount: updated.amount.toString(),
    dueAt: updated.dueAt.toISOString(),
    paidAt: updated.paidAt ? updated.paidAt.toISOString() : null,
  };
}

export async function createMaintenanceRecord(
  workspaceId: string,
  input: {
    assetName: string;
    taskSummary: string;
    nextDueAt?: string | null;
    notes?: string | null;
  },
) {
  const row = await db.maintenanceRecord.create({
    data: {
      workspaceId,
      assetName: input.assetName,
      taskSummary: input.taskSummary,
      nextDueAt: input.nextDueAt ? parseDate(input.nextDueAt) : null,
      notes: input.notes ?? null,
    },
  });
  return {
    ...row,
    nextDueAt: row.nextDueAt ? row.nextDueAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

// Life Admin (strictly private per ownerUserId!)
export async function getLifeAdminSnapshot(workspaceId: string, ownerUserId: string) {
  const now = Date.now();
  const [docs, obligations] = await Promise.all([
    db.importantDocumentRecord.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: { expiresAt: "asc" },
      take: 50,
    }),
    db.lifeObligation.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: { dueAt: "asc" },
      take: 50,
    }),
  ]);

  const radar = [
    ...docs
      .filter((d) => d.expiresAt)
      .map((d) => ({
        id: `doc:${d.id}`,
        title: d.title,
        kind: "Document expiry",
        category: d.category,
        dueAt: d.expiresAt!.toISOString(),
        daysRemaining: Math.ceil((d.expiresAt!.getTime() - now) / 86_400_000),
      })),
    ...obligations
      .filter((o) => o.status !== "USER_MARKED_COMPLETE")
      .map((o) => ({
        id: `obl:${o.id}`,
        title: o.title,
        kind: "Obligation / renewal",
        category: o.category,
        dueAt: o.dueAt.toISOString(),
        daysRemaining: Math.ceil((o.dueAt.getTime() - now) / 86_400_000),
      })),
  ].sort((a, b) => a.daysRemaining - b.daysRemaining);

  return {
    documents: docs.map((d) => ({
      ...d,
      expiresAt: d.expiresAt ? d.expiresAt.toISOString() : null,
    })),
    obligations: obligations.map((o) => ({
      ...o,
      dueAt: o.dueAt.toISOString(),
    })),
    radar,
    disclaimer:
      "NEXUS tracks user-entered dates and reminders — it never claims official government or provider renewals were completed automatically.",
  };
}

export async function createLifeAdminRecord(
  workspaceId: string,
  ownerUserId: string,
  input: {
    kind: "document_record" | "obligation";
    title: string;
    category: ObligationCategory;
    date: string;
    referenceNo?: string | null;
    issuer?: string | null;
    documentId?: string | null;
    notes?: string | null;
  },
) {
  if (input.documentId) {
    const ownedDoc = await db.document.findFirst({
      where: { id: input.documentId, workspaceId, ownerUserId },
      select: { id: true },
    });
    if (!ownedDoc) throw new AppError("NOT_FOUND", "Referenced document not found.", 404);
  }

  if (input.kind === "document_record") {
    const created = await db.importantDocumentRecord.create({
      data: {
        workspaceId,
        ownerUserId,
        title: input.title,
        category: input.category,
        referenceNo: input.referenceNo ?? null,
        issuer: input.issuer ?? null,
        expiresAt: parseDate(input.date),
        documentId: input.documentId ?? null,
        notes: input.notes ?? null,
      },
    });
    return {
      ...created,
      expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
    };
  }

  const created = await db.lifeObligation.create({
    data: {
      workspaceId,
      ownerUserId,
      title: input.title,
      category: input.category,
      dueAt: parseDate(input.date),
      notes: input.notes ?? null,
    },
  });
  return { ...created, dueAt: created.dueAt.toISOString() };
}

export async function updateObligationStatus(
  workspaceId: string,
  ownerUserId: string,
  id: string,
  status: ObligationStatus,
) {
  const existing = await db.lifeObligation.findFirst({
    where: { id, workspaceId, ownerUserId },
    select: { id: true },
  });
  if (!existing) throw new AppError("NOT_FOUND", "Obligation not found.", 404);
  const updated = await db.lifeObligation.update({ where: { id }, data: { status } });
  return { ...updated, dueAt: updated.dueAt.toISOString() };
}
