import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import { searchProductsExternal } from "@/domains/shopping/adapter";
import {
  addPriceObservation,
  addShoppingListItem,
  cloneTemplateToList,
  createProductWatch,
  createShoppingList,
  createWarrantyRecord,
  listProductWatches,
  listWarrantiesAndReturns,
} from "@/domains/shopping/service";

describe("Phase D2 Shopping templates, Decimal price watch alerts & privacy isolation", () => {
  const suffix = randomUUID().slice(0, 8);
  let userAId = "";
  let userBId = "";
  let sharedWsId = "";

  beforeAll(async () => {
    const [uA, uB] = await Promise.all([
      db.user.create({ data: { email: `d2-a-${suffix}@test.local`, name: "D2 Alpha" } }),
      db.user.create({ data: { email: `d2-b-${suffix}@test.local`, name: "D2 Beta" } }),
    ]);
    userAId = uA.id;
    userBId = uB.id;
    await ensureUserBootstrapped({ userId: userAId, name: uA.name, email: uA.email });
    await ensureUserBootstrapped({ userId: userBId, name: uB.name, email: uB.email });

    sharedWsId = (
      await db.workspace.create({
        data: {
          name: `Shared D2 ${suffix}`,
          slug: `shared-d2-${suffix}`,
          type: "SHARED",
          ownerUserId: userAId,
          members: {
            create: [
              { userId: userAId, role: "OWNER", status: "ACTIVE" },
              { userId: userBId, role: "MEMBER", status: "ACTIVE" },
            ],
          },
        },
      })
    ).id;
  });

  afterAll(async () => {
    const ids = [userAId, userBId].filter(Boolean);
    if (ids.length > 0) {
      await db.workspace.deleteMany({ where: { ownerUserId: { in: ids } } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
    }
    await db.$disconnect();
  });

  it("clones reusable shopping templates cleanly and reports unconfigured external search honestly", async () => {
    const tpl = await createShoppingList(sharedWsId, userAId, {
      name: `Pantry ${suffix}`,
      isTemplate: true,
    });
    await addShoppingListItem(sharedWsId, tpl.id, { name: "Oats", quantity: "2" });

    const clone = await cloneTemplateToList(sharedWsId, userBId, tpl.id);
    expect(clone.isTemplate).toBe(false);
    expect(clone.items).toHaveLength(1);
    expect(clone.items[0]?.name).toBe("Oats");

    const ext = await searchProductsExternal("laptop");
    expect(ext.configured).toBe(false);
    expect(ext.items).toHaveLength(0);
  });

  it("fires price-watch notification on threshold hit and isolates private watches/warranties", async () => {
    const watch = await createProductWatch(sharedWsId, userAId, {
      title: `Monitor ${suffix}`,
      targetPrice: "250.00",
      currency: "USD",
    });

    const high = await addPriceObservation(sharedWsId, userAId, watch.id, {
      price: "299.99",
      currency: "USD",
    });
    expect(high.thresholdMet).toBe(false);

    const hit = await addPriceObservation(sharedWsId, userAId, watch.id, {
      price: "249.50",
      currency: "USD",
    });
    expect(hit.thresholdMet).toBe(true);

    // User B cannot view User A's private watches or warranties inside shared workspace
    expect(await listProductWatches(sharedWsId, userBId)).toHaveLength(0);
    await createWarrantyRecord(sharedWsId, userAId, {
      productName: `Phone ${suffix}`,
      purchasedAt: "2026-12-01",
      expiresAt: "2028-12-01",
    });
    const bAdmin = await listWarrantiesAndReturns(sharedWsId, userBId);
    expect(bAdmin.warranties).toHaveLength(0);
  });
});
