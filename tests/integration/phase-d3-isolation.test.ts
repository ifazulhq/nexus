import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import {
  addItineraryItem,
  addPackingItem,
  createGroceryItem,
  createHouseholdBill,
  createHouseholdTask,
  createLifeAdminRecord,
  createTrip,
  getHouseholdSnapshot,
  getLifeAdminSnapshot,
  listTrips,
  toggleHouseholdBillPaid,
  togglePackingItem,
  updateObligationStatus,
} from "@/domains/life/service";

describe("Phase D3 Travel, Household sharing & strict Life Admin privacy isolation", () => {
  const suffix = randomUUID().slice(0, 8);
  let userAId = "";
  let userBId = "";
  let sharedWsId = "";

  beforeAll(async () => {
    const [uA, uB] = await Promise.all([
      db.user.create({ data: { email: `d3-a-${suffix}@test.local`, name: "D3 Alpha" } }),
      db.user.create({ data: { email: `d3-b-${suffix}@test.local`, name: "D3 Beta" } }),
    ]);
    userAId = uA.id;
    userBId = uB.id;
    await ensureUserBootstrapped({ userId: userAId, name: uA.name, email: uA.email });
    await ensureUserBootstrapped({ userId: userBId, name: uB.name, email: uB.email });

    sharedWsId = (
      await db.workspace.create({
        data: {
          name: `Shared D3 ${suffix}`,
          slug: `shared-d3-${suffix}`,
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

  it("manages trips with itinerary stops, packing items, and Decimal validation", async () => {
    const trip = await createTrip(sharedWsId, userAId, {
      title: `Lisbon ${suffix}`,
      destination: "Lisbon, Portugal",
      timezone: "Europe/Lisbon",
      startDate: "2027-05-01",
      endDate: "2027-05-06",
      budgetAmount: "1200.50",
      currency: "USD",
    });

    await addItineraryItem(sharedWsId, trip.id, {
      dayNumber: 1,
      title: "Alfama walk",
      location: "Old Town",
    });
    const pack = await addPackingItem(sharedWsId, trip.id, "Passport");
    await togglePackingItem(sharedWsId, pack.id, true);

    const rows = await listTrips(sharedWsId);
    const found = rows.find((t) => t.id === trip.id);
    expect(found).toBeDefined();
    expect(found?.itineraryItems).toHaveLength(1);
    expect(found?.packingItems[0]?.packed).toBe(true);
    expect(found?.budgetAmount).toBe("1200.5");

    await expect(
      createTrip(sharedWsId, userAId, {
        title: "Invalid",
        destination: "Nowhere",
        timezone: "UTC",
        startDate: "2027-06-10",
        endDate: "2027-06-05",
        currency: "USD",
      }),
    ).rejects.toThrow(/End date/i);
  });

  it("shares household tasks, groceries & bills within a shared workspace", async () => {
    await createHouseholdTask(sharedWsId, userAId, {
      title: `Water plants ${suffix}`,
      assigneeName: "Beta",
    });
    await createGroceryItem(sharedWsId, `Bread ${suffix}`, "2");
    const bill = await createHouseholdBill(sharedWsId, {
      title: `Fiber ${suffix}`,
      amount: "65.00",
      currency: "USD",
      dueAt: "2027-02-15",
    });
    const paid = await toggleHouseholdBillPaid(sharedWsId, bill.id, true);
    expect(paid.paid).toBe(true);
    expect(paid.paidAt).not.toBeNull();

    const snap = await getHouseholdSnapshot(sharedWsId);
    expect(snap.tasks.some((t) => t.title === `Water plants ${suffix}`)).toBe(true);
    expect(snap.groceries.some((g) => g.name === `Bread ${suffix}`)).toBe(true);
    expect(snap.bills.some((b) => b.id === bill.id && b.paid)).toBe(true);
  });

  it("isolates Life Admin records strictly per owner, sorts radar, and excludes completed obligations", async () => {
    const soon = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const later = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);

    await createLifeAdminRecord(sharedWsId, userAId, {
      kind: "document_record",
      title: `Passport ${suffix}`,
      category: "ID_PASSPORT",
      date: later,
      issuer: "Gov",
    });
    const obl = await createLifeAdminRecord(sharedWsId, userAId, {
      kind: "obligation",
      title: `Insurance ${suffix}`,
      category: "INSURANCE",
      date: soon,
    });

    const aSnap = await getLifeAdminSnapshot(sharedWsId, userAId);
    expect(aSnap.radar).toHaveLength(2);
    expect(aSnap.radar[0]?.title).toBe(`Insurance ${suffix}`);
    expect(aSnap.radar[1]?.title).toBe(`Passport ${suffix}`);
    expect(aSnap.disclaimer).toMatch(/never claims official/i);

    // User B must NOT see User A's Life Admin records inside the shared workspace
    const bSnap = await getLifeAdminSnapshot(sharedWsId, userBId);
    expect(bSnap.documents).toHaveLength(0);
    expect(bSnap.obligations).toHaveLength(0);
    expect(bSnap.radar).toHaveLength(0);

    // User B cannot update User A's obligation
    await expect(
      updateObligationStatus(sharedWsId, userBId, obl.id, "USER_MARKED_COMPLETE"),
    ).rejects.toThrow(/not found/i);

    // User A marks obligation complete -> removed from radar
    await updateObligationStatus(sharedWsId, userAId, obl.id, "USER_MARKED_COMPLETE");
    const afterComplete = await getLifeAdminSnapshot(sharedWsId, userAId);
    expect(afterComplete.radar.some((r) => r.title === `Insurance ${suffix}`)).toBe(false);
    expect(afterComplete.radar.some((r) => r.title === `Passport ${suffix}`)).toBe(true);
  });
});
