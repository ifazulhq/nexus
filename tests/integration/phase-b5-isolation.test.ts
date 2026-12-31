import { existsSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import { getWorkspaceAnalytics } from "@/domains/analytics/service";
import { uploadDocument } from "@/domains/documents/service";
import {
  deleteUserAccountWithCascade,
  exportFullUserData,
  exportFullUserSummaryCsv,
  listUserAuditLogs,
  listUserConsents,
  upsertUserConsent,
} from "@/domains/privacy/service";

describe("Phase B5 analytics isolation, full export, consents & account deletion cascade (live PostgreSQL)", () => {
  const suffix = randomUUID().slice(0, 8);
  let userAId = "";
  let userBId = "";
  let userAEmail = "";
  let sharedWsId = "";
  let docDiskPath = "";

  beforeAll(async () => {
    userAEmail = `b5-a-${suffix}@test.local`;
    const [uA, uB] = await Promise.all([
      db.user.create({ data: { email: userAEmail, name: "B5 Alpha" } }),
      db.user.create({ data: { email: `b5-b-${suffix}@test.local`, name: "B5 Beta" } }),
    ]);
    userAId = uA.id;
    userBId = uB.id;
    await ensureUserBootstrapped({ userId: userAId, name: uA.name, email: uA.email });
    await ensureUserBootstrapped({ userId: userBId, name: uB.name, email: uB.email });

    const shared = await db.workspace.create({
      data: {
        name: `Shared B5 ${suffix}`,
        slug: `shared-b5-${suffix}`,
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

  it("isolates private finance & AI usage analytics even inside the same SHARED workspace", async () => {
    const now = new Date();
    await Promise.all([
      db.task.create({
        data: {
          workspaceId: sharedWsId,
          createdByUserId: userAId,
          title: `=FormulaTask ${suffix}`,
          status: "DONE",
          completedAt: now,
        },
      }),
      db.transaction.create({
        data: {
          workspaceId: sharedWsId,
          ownerUserId: userAId,
          type: "EXPENSE",
          amount: "45.0000",
          currency: "USD",
          merchant: "Alpha Private Shop",
          occurredAt: now,
        },
      }),
      db.aIUsageRecord.create({
        data: {
          userId: userAId,
          workspaceId: sharedWsId,
          provider: "gemini",
          model: "gemini-2.5-flash",
          operation: "chat",
          promptTokens: 100,
          completionTokens: 50,
          totalTokens: 150,
          estimatedCostUsd: "0.000045",
        },
      }),
    ]);

    const analyticsA = await getWorkspaceAnalytics({
      workspaceId: sharedWsId,
      userId: userAId,
      timezone: "UTC",
      windowRaw: "30d",
    });
    expect(analyticsA.productivity.completionRatePercent).toBe(100);
    expect(analyticsA.finance.currencyTotals).toHaveLength(1);
    expect(analyticsA.aiUsage.totalTokens).toBe(150);

    const analyticsB = await getWorkspaceAnalytics({
      workspaceId: sharedWsId,
      userId: userBId,
      timezone: "UTC",
      windowRaw: "30d",
    });
    expect(analyticsB.finance.currencyTotals).toHaveLength(0);
    expect(analyticsB.aiUsage.totalTokens).toBe(0);
  });

  it("manages versioned consents, redacted audit logs, and secret-free JSON/CSV exports", async () => {
    const updated = await upsertUserConsent({
      userId: userAId,
      key: "analytics_workspace_metrics",
      granted: true,
    });
    expect(updated.granted).toBe(true);

    const list = await listUserConsents(userAId);
    expect(list.find((c) => c.key === "analytics_workspace_metrics")?.granted).toBe(true);

    const logsA = await listUserAuditLogs(userAId);
    expect(logsA.some((l) => l.action === "privacy.consent.updated")).toBe(true);
    const logsB = await listUserAuditLogs(userBId);
    expect(logsB.some((l) => l.action === "privacy.consent.updated")).toBe(false);

    const doc = await uploadDocument({
      workspaceId: sharedWsId,
      ownerUserId: userAId,
      fileName: `export-check-${suffix}.txt`,
      buffer: Buffer.from("Personal archive check"),
    });
    const docRow = await db.document.findUniqueOrThrow({ where: { id: doc.id } });
    docDiskPath = path.resolve(
      process.env.STORAGE_LOCAL_ROOT ?? "./.nexus-storage",
      docRow.storageKey,
    );
    expect(existsSync(docDiskPath)).toBe(true);

    const jsonExport = await exportFullUserData(userAId);
    expect(jsonExport.user.email).toBe(userAEmail);
    expect(jsonExport.finance.transactions).toHaveLength(1);
    expect(jsonExport.documents.metadataOnly).toHaveLength(1);
    expect(JSON.stringify(jsonExport)).not.toContain("storageKey");

    const csvExport = await exportFullUserSummaryCsv(userAId);
    expect(csvExport).toContain(`'=FormulaTask ${suffix}`);
  });

  it("blocks deletion while owning active shared workspace, then cascades cleanly once unblocked", async () => {
    // Wrong phrase
    await expect(
      deleteUserAccountWithCascade({
        userId: userAId,
        confirmEmail: userAEmail,
        confirmPhrase: "WRONG",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

    // Blocked by shared workspace with active User B
    await expect(
      deleteUserAccountWithCascade({
        userId: userAId,
        confirmEmail: userAEmail,
        confirmPhrase: "DELETE",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    // Remove User B from shared workspace -> deletion proceeds and cascades disk files
    await db.workspaceMember.deleteMany({
      where: { workspaceId: sharedWsId, userId: userBId },
    });

    const del = await deleteUserAccountWithCascade({
      userId: userAId,
      confirmEmail: userAEmail,
      confirmPhrase: "DELETE",
    });
    expect(del.deleted).toBe(true);
    expect(del.deletedDocumentsCount).toBe(1);
    expect(existsSync(docDiskPath)).toBe(false);
    expect(await db.user.findUnique({ where: { id: userAId } })).toBeNull();
    // User B remains completely intact!
    expect(await db.user.findUnique({ where: { id: userBId } })).not.toBeNull();
  });
});
