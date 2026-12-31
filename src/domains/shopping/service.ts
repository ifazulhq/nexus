import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { parseMoneyToScaled, scaledToDecimalString } from "@/lib/money";
import { sanitizeOptionalHttpUrl } from "@/domains/finance/schemas";

function parseDate(raw: string): Date {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T00:00:00.000Z`) : new Date(raw);
  if (Number.isNaN(d.getTime())) {
    throw new AppError("VALIDATION_ERROR", "Invalid date.", 400);
  }
  return d;
}

async function assertOwnedDocument(
  workspaceId: string,
  ownerUserId: string,
  documentId?: string | null,
) {
  if (!documentId) return;
  const doc = await db.document.findFirst({
    where: { id: documentId, workspaceId, ownerUserId },
    select: { id: true },
  });
  if (!doc) {
    throw new AppError("NOT_FOUND", "Referenced proof-of-purchase document not found.", 404);
  }
}

export async function listShoppingLists(workspaceId: string) {
  const lists = await db.shoppingList.findMany({
    where: { workspaceId, archivedAt: null },
    include: {
      items: { orderBy: [{ completed: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }] },
    },
    orderBy: [{ isTemplate: "desc" }, { updatedAt: "desc" }],
    take: 50,
  });

  return lists.map((l) => ({
    id: l.id,
    name: l.name,
    description: l.description,
    isTemplate: l.isTemplate,
    createdAt: l.createdAt.toISOString(),
    items: l.items.map((it) => ({
      id: it.id,
      name: it.name,
      quantity: it.quantity,
      unit: it.unit,
      notes: it.notes,
      priority: it.priority,
      completed: it.completed,
      estimatedPrice: it.estimatedPrice ? it.estimatedPrice.toString() : null,
      currency: it.currency,
    })),
  }));
}

export async function createShoppingList(
  workspaceId: string,
  userId: string,
  input: { name: string; description?: string | null; isTemplate?: boolean },
) {
  const created = await db.shoppingList.create({
    data: {
      workspaceId,
      createdByUserId: userId,
      name: input.name,
      description: input.description ?? null,
      isTemplate: Boolean(input.isTemplate),
    },
    include: { items: true },
  });
  return { ...created, createdAt: created.createdAt.toISOString(), items: [] };
}

export async function cloneTemplateToList(
  workspaceId: string,
  userId: string,
  sourceListId: string,
) {
  const source = await db.shoppingList.findFirst({
    where: { id: sourceListId, workspaceId },
    include: { items: { orderBy: { sortOrder: "asc" } } },
  });
  if (!source) throw new AppError("NOT_FOUND", "Template list not found.", 404);

  const created = await db.shoppingList.create({
    data: {
      workspaceId,
      createdByUserId: userId,
      name: `${source.name} (Copy)`,
      description: source.description,
      isTemplate: false,
      items: {
        create: source.items.map((it, idx) => ({
          name: it.name,
          quantity: it.quantity,
          unit: it.unit,
          notes: it.notes,
          priority: it.priority,
          completed: false,
          sortOrder: idx,
          estimatedPrice: it.estimatedPrice,
          currency: it.currency,
        })),
      },
    },
    include: { items: true },
  });

  return {
    id: created.id,
    name: created.name,
    description: created.description,
    isTemplate: created.isTemplate,
    createdAt: created.createdAt.toISOString(),
    items: created.items.map((it) => ({
      id: it.id,
      name: it.name,
      quantity: it.quantity,
      unit: it.unit,
      notes: it.notes,
      priority: it.priority,
      completed: it.completed,
      estimatedPrice: it.estimatedPrice ? it.estimatedPrice.toString() : null,
      currency: it.currency,
    })),
  };
}

export async function deleteShoppingList(workspaceId: string, listId: string) {
  const existing = await db.shoppingList.findFirst({
    where: { id: listId, workspaceId },
    select: { id: true },
  });
  if (!existing) throw new AppError("NOT_FOUND", "Shopping list not found.", 404);
  await db.shoppingList.delete({ where: { id: listId } });
  return { deleted: true };
}

export async function addShoppingListItem(
  workspaceId: string,
  listId: string,
  input: {
    name: string;
    quantity?: string;
    unit?: string | null;
    notes?: string | null;
    priority?: "LOW" | "MEDIUM" | "HIGH";
    estimatedPrice?: string | null;
    currency?: string;
  },
) {
  const list = await db.shoppingList.findFirst({
    where: { id: listId, workspaceId },
    select: { id: true },
  });
  if (!list) throw new AppError("NOT_FOUND", "Shopping list not found.", 404);

  const created = await db.shoppingListItem.create({
    data: {
      listId,
      name: input.name,
      quantity: input.quantity ?? "1",
      unit: input.unit ?? null,
      notes: input.notes ?? null,
      priority: input.priority ?? "MEDIUM",
      estimatedPrice: input.estimatedPrice
        ? scaledToDecimalString(parseMoneyToScaled(input.estimatedPrice))
        : null,
      currency: (input.currency ?? "USD").toUpperCase(),
    },
  });

  return {
    id: created.id,
    name: created.name,
    quantity: created.quantity,
    unit: created.unit,
    notes: created.notes,
    priority: created.priority,
    completed: created.completed,
    estimatedPrice: created.estimatedPrice ? created.estimatedPrice.toString() : null,
    currency: created.currency,
  };
}

export async function updateShoppingListItem(
  workspaceId: string,
  itemId: string,
  input: {
    completed?: boolean;
    quantity?: string;
    notes?: string | null;
    priority?: "LOW" | "MEDIUM" | "HIGH";
  },
) {
  const item = await db.shoppingListItem.findFirst({
    where: { id: itemId, list: { workspaceId } },
    select: { id: true },
  });
  if (!item) throw new AppError("NOT_FOUND", "Shopping list item not found.", 404);

  return db.shoppingListItem.update({
    where: { id: itemId },
    data: {
      ...(input.completed !== undefined ? { completed: input.completed } : {}),
      ...(input.quantity !== undefined ? { quantity: input.quantity } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
    },
  });
}

// Wishlist (private per ownerUserId)
export async function listWishlist(workspaceId: string, ownerUserId: string) {
  const rows = await db.wishlistItem.findMany({
    where: { workspaceId, ownerUserId },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return rows.map((r) => ({
    ...r,
    targetPrice: r.targetPrice ? r.targetPrice.toString() : null,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function createWishlistItem(
  workspaceId: string,
  ownerUserId: string,
  input: {
    title: string;
    merchant?: string | null;
    productUrl?: string | null;
    notes?: string | null;
    targetPrice?: string | null;
    currency?: string;
    priority?: "LOW" | "MEDIUM" | "HIGH";
  },
) {
  const row = await db.wishlistItem.create({
    data: {
      workspaceId,
      ownerUserId,
      title: input.title,
      merchant: input.merchant ?? null,
      productUrl: sanitizeOptionalHttpUrl(input.productUrl),
      notes: input.notes ?? null,
      targetPrice: input.targetPrice
        ? scaledToDecimalString(parseMoneyToScaled(input.targetPrice))
        : null,
      currency: (input.currency ?? "USD").toUpperCase(),
      priority: input.priority ?? "MEDIUM",
    },
  });
  return {
    ...row,
    targetPrice: row.targetPrice ? row.targetPrice.toString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

// Price Watches (private per ownerUserId)
export async function listProductWatches(workspaceId: string, ownerUserId: string) {
  const rows = await db.productWatch.findMany({
    where: { workspaceId, ownerUserId },
    include: {
      observations: { orderBy: { observedAt: "desc" }, take: 5 },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return rows.map((w) => ({
    id: w.id,
    title: w.title,
    merchant: w.merchant,
    productUrl: w.productUrl,
    targetPrice: w.targetPrice.toString(),
    lastPrice: w.lastPrice ? w.lastPrice.toString() : null,
    currency: w.currency,
    sourceProvider: w.sourceProvider,
    thresholdTriggered: w.thresholdTriggered,
    lastCheckedAt: w.lastCheckedAt ? w.lastCheckedAt.toISOString() : null,
    observations: w.observations.map((o) => ({
      id: o.id,
      price: o.price.toString(),
      currency: o.currency,
      merchant: o.merchant,
      availability: o.availability,
      source: o.source,
      observedAt: o.observedAt.toISOString(),
    })),
  }));
}

export async function createProductWatch(
  workspaceId: string,
  ownerUserId: string,
  input: {
    title: string;
    merchant?: string | null;
    productUrl?: string | null;
    targetPrice: string;
    currency?: string;
  },
) {
  const created = await db.productWatch.create({
    data: {
      workspaceId,
      ownerUserId,
      title: input.title,
      merchant: input.merchant ?? null,
      productUrl: sanitizeOptionalHttpUrl(input.productUrl),
      targetPrice: scaledToDecimalString(parseMoneyToScaled(input.targetPrice)),
      currency: (input.currency ?? "USD").toUpperCase(),
      sourceProvider: "manual",
    },
    include: { observations: true },
  });
  return {
    id: created.id,
    title: created.title,
    merchant: created.merchant,
    productUrl: created.productUrl,
    targetPrice: created.targetPrice.toString(),
    lastPrice: null,
    currency: created.currency,
    sourceProvider: created.sourceProvider,
    thresholdTriggered: false,
    lastCheckedAt: null,
    observations: [],
  };
}

export async function addPriceObservation(
  workspaceId: string,
  ownerUserId: string,
  watchId: string,
  input: {
    price: string;
    currency?: string;
    merchant?: string | null;
    availability?: string | null;
  },
) {
  const watch = await db.productWatch.findFirst({
    where: { id: watchId, workspaceId, ownerUserId },
  });
  if (!watch) throw new AppError("NOT_FOUND", "Product watch not found.", 404);

  const observedScaled = parseMoneyToScaled(input.price);
  const targetScaled = parseMoneyToScaled(watch.targetPrice.toString());
  const currency = (input.currency ?? watch.currency).toUpperCase();
  const thresholdMet = currency === watch.currency && observedScaled <= targetScaled;

  const obs = await db.productPriceObservation.create({
    data: {
      productWatchId: watch.id,
      price: scaledToDecimalString(observedScaled),
      currency,
      merchant: input.merchant ?? watch.merchant,
      availability: input.availability ?? null,
      source: "manual_entry",
    },
  });

  await db.productWatch.update({
    where: { id: watch.id },
    data: {
      lastPrice: scaledToDecimalString(observedScaled),
      lastCheckedAt: obs.observedAt,
      thresholdTriggered: thresholdMet || watch.thresholdTriggered,
    },
  });

  if (thresholdMet) {
    await db.notification.upsert({
      where: { idempotencyKey: `pricewatch:${watch.id}:${obs.id}` },
      update: {},
      create: {
        workspaceId,
        userId: ownerUserId,
        category: "FINANCE",
        title: `Price threshold met: ${watch.title}`,
        body: `Recorded price ${scaledToDecimalString(observedScaled)} ${currency} reached target ${watch.targetPrice.toString()} ${watch.currency}.`,
        deepLink: "/shopping",
        idempotencyKey: `pricewatch:${watch.id}:${obs.id}`,
      },
    });
  }

  return {
    observation: {
      id: obs.id,
      price: obs.price.toString(),
      currency: obs.currency,
      merchant: obs.merchant,
      availability: obs.availability,
      source: obs.source,
      observedAt: obs.observedAt.toISOString(),
    },
    thresholdMet,
  };
}

// Warranties & Returns (private per ownerUserId)
export async function listWarrantiesAndReturns(workspaceId: string, ownerUserId: string) {
  const [warranties, returns] = await Promise.all([
    db.warrantyRecord.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: { expiresAt: "asc" },
      take: 50,
    }),
    db.returnReminder.findMany({
      where: { workspaceId, ownerUserId },
      orderBy: { returnByAt: "asc" },
      take: 50,
    }),
  ]);
  return {
    warranties: warranties.map((w) => ({
      ...w,
      purchasedAt: w.purchasedAt.toISOString(),
      expiresAt: w.expiresAt.toISOString(),
    })),
    returns: returns.map((r) => ({
      ...r,
      returnByAt: r.returnByAt.toISOString(),
    })),
  };
}

export async function createWarrantyRecord(
  workspaceId: string,
  ownerUserId: string,
  input: {
    productName: string;
    merchant?: string | null;
    orderRef?: string | null;
    purchasedAt: string;
    expiresAt: string;
    documentId?: string | null;
    notes?: string | null;
  },
) {
  await assertOwnedDocument(workspaceId, ownerUserId, input.documentId);
  const created = await db.warrantyRecord.create({
    data: {
      workspaceId,
      ownerUserId,
      productName: input.productName,
      merchant: input.merchant ?? null,
      orderRef: input.orderRef ?? null,
      purchasedAt: parseDate(input.purchasedAt),
      expiresAt: parseDate(input.expiresAt),
      documentId: input.documentId ?? null,
      notes: input.notes ?? null,
    },
  });
  return {
    ...created,
    purchasedAt: created.purchasedAt.toISOString(),
    expiresAt: created.expiresAt.toISOString(),
  };
}

export async function createReturnReminder(
  workspaceId: string,
  ownerUserId: string,
  input: {
    productName: string;
    merchant?: string | null;
    orderRef?: string | null;
    returnByAt: string;
    documentId?: string | null;
    notes?: string | null;
  },
) {
  await assertOwnedDocument(workspaceId, ownerUserId, input.documentId);
  const created = await db.returnReminder.create({
    data: {
      workspaceId,
      ownerUserId,
      productName: input.productName,
      merchant: input.merchant ?? null,
      orderRef: input.orderRef ?? null,
      returnByAt: parseDate(input.returnByAt),
      documentId: input.documentId ?? null,
      notes: input.notes ?? null,
    },
  });
  return { ...created, returnByAt: created.returnByAt.toISOString() };
}

export async function updateReturnReminderStatus(
  workspaceId: string,
  ownerUserId: string,
  id: string,
  status: "OPEN" | "COMPLETED" | "DISMISSED",
) {
  const existing = await db.returnReminder.findFirst({
    where: { id, workspaceId, ownerUserId },
    select: { id: true },
  });
  if (!existing) throw new AppError("NOT_FOUND", "Return reminder not found.", 404);
  const data: Prisma.ReturnReminderUpdateInput = { status };
  const updated = await db.returnReminder.update({ where: { id }, data });
  return { ...updated, returnByAt: updated.returnByAt.toISOString() };
}
