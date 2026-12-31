import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import {
  createArtifact,
  createExportJob,
  deleteArtifact,
  getArtifactById,
  readSignedExportBytes,
  restoreArtifactVersion,
  updateArtifact,
} from "@/domains/create/service";
import { generateProactiveInsights, updateInsightStatus } from "@/domains/create/insights";

describe("Phase C4 Create Studio versions, signed export confirmation, insights & isolation", () => {
  const suffix = randomUUID().slice(0, 8);
  let userAId = "";
  let userBId = "";
  let wsAId = "";
  let wsBId = "";

  beforeAll(async () => {
    const [uA, uB] = await Promise.all([
      db.user.create({ data: { email: `c4-a-${suffix}@test.local`, name: "C4 Alpha" } }),
      db.user.create({ data: { email: `c4-b-${suffix}@test.local`, name: "C4 Beta" } }),
    ]);
    userAId = uA.id;
    userBId = uB.id;
    await ensureUserBootstrapped({ userId: userAId, name: uA.name, email: uA.email });
    await ensureUserBootstrapped({ userId: userBId, name: uB.name, email: uB.email });

    const [pA, pB] = await Promise.all([
      db.workspace.findFirstOrThrow({ where: { ownerUserId: userAId, type: "PERSONAL" } }),
      db.workspace.findFirstOrThrow({ where: { ownerUserId: userBId, type: "PERSONAL" } }),
    ]);
    wsAId = pA.id;
    wsBId = pB.id;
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

  it("tracks versions, restores prior version, signs exports honestly, confirms DOWNLOADED on read, and cascades delete", async () => {
    const art = await createArtifact({
      workspaceId: wsAId,
      ownerUserId: userAId,
      title: `Report ${suffix}`,
      category: "DOCUMENT_REPORT",
      brief: "Initial review",
      useAiDraft: false,
    });
    expect(art.currentVersion).toBe(1);
    const v1Id = art.versions[0]!.id;

    // User B cannot access User A's artifact
    await expect(getArtifactById(wsBId, userBId, art.id)).rejects.toThrow(/not found/i);

    const v2 = await updateArtifact({
      workspaceId: wsAId,
      ownerUserId: userAId,
      id: art.id,
      content: "# Updated v2\nChanged body.",
    });
    expect(v2.currentVersion).toBe(2);

    const restored = await restoreArtifactVersion({
      workspaceId: wsAId,
      ownerUserId: userAId,
      artifactId: art.id,
      versionId: v1Id,
    });
    expect(restored.currentVersion).toBe(3);
    expect(restored.content).toBe(art.content);

    // Export starts in READY (not falsely claimed DOWNLOADED!)
    const exported = await createExportJob({
      workspaceId: wsAId,
      ownerUserId: userAId,
      artifactId: art.id,
      format: "MARKDOWN",
    });
    expect(exported.exportJob.status).toBe("READY");
    expect(exported.exportJob.downloadConfirmedAt).toBeNull();

    const parsedUrl = new URL(exported.downloadUrl, "http://localhost:3000");
    // Cross-user download blocked
    await expect(
      readSignedExportBytes({
        exportId: exported.exportJob.id,
        workspaceId: wsBId,
        userId: userBId,
        expRaw: parsedUrl.searchParams.get("exp"),
        sigRaw: parsedUrl.searchParams.get("sig"),
      }),
    ).rejects.toThrow(/Invalid or expired/i);

    // Valid download transitions ExportJob to DOWNLOADED with timestamp
    const dl = await readSignedExportBytes({
      exportId: exported.exportJob.id,
      workspaceId: wsAId,
      userId: userAId,
      expRaw: parsedUrl.searchParams.get("exp"),
      sigRaw: parsedUrl.searchParams.get("sig"),
    });
    expect(dl.bytes.length).toBeGreaterThan(10);

    const confirmed = await db.exportJob.findUniqueOrThrow({
      where: { id: exported.exportJob.id },
    });
    expect(confirmed.status).toBe("DOWNLOADED");
    expect(confirmed.downloadConfirmedAt).not.toBeNull();

    await deleteArtifact({ workspaceId: wsAId, ownerUserId: userAId, id: art.id });
    expect(await db.exportJob.findUnique({ where: { id: exported.exportJob.id } })).toBeNull();
  });

  it("generates idempotent authorized proactive insights and respects dismiss/snooze", async () => {
    await db.task.create({
      data: {
        workspaceId: wsAId,
        createdByUserId: userAId,
        title: `Overdue Insight Task ${suffix}`,
        status: "TODO",
        dueAt: new Date(Date.now() - 86_400_000),
      },
    });

    const first = await generateProactiveInsights(wsAId, userAId);
    const overdue = first.find((i) => i.title.includes("overdue task"));
    expect(overdue).toBeTruthy();

    // User B does not see User A's insight
    const betaInsights = await generateProactiveInsights(wsBId, userBId);
    expect(betaInsights.some((i) => i.summary.includes(`Overdue Insight Task ${suffix}`))).toBe(
      false,
    );

    const dismissed = await updateInsightStatus({
      workspaceId: wsAId,
      userId: userAId,
      insightId: overdue!.id,
      action: "dismiss",
    });
    expect(dismissed.status).toBe("DISMISSED");

    // Re-running generation preserves DISMISSED status instead of nagging again
    await generateProactiveInsights(wsAId, userAId);
    const reloaded = await db.proactiveInsight.findUniqueOrThrow({ where: { id: overdue!.id } });
    expect(reloaded.status).toBe("DISMISSED");
  });
});
