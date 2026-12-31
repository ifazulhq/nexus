import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import {
  attemptApprovedSendDraft,
  createContact,
  createDraft,
  createFollowUp,
  getCommunicationSnapshot,
  updateDraft,
} from "@/domains/communication/service";
import {
  deleteVoiceTranscript,
  getVoiceSnapshot,
  recordVoiceTranscript,
  resolveVoiceCommand,
} from "@/domains/voice/service";

describe("Phase D5 Communication approval gates, honest send & Voice privacy isolation", () => {
  const suffix = randomUUID().slice(0, 8);
  let userAId = "";
  let userBId = "";
  let sharedWsId = "";

  beforeAll(async () => {
    const [uA, uB] = await Promise.all([
      db.user.create({ data: { email: `d5-a-${suffix}@test.local`, name: "D5 Alpha" } }),
      db.user.create({ data: { email: `d5-b-${suffix}@test.local`, name: "D5 Beta" } }),
    ]);
    userAId = uA.id;
    userBId = uB.id;
    await ensureUserBootstrapped({ userId: userAId, name: uA.name, email: uA.email });
    await ensureUserBootstrapped({ userId: userBId, name: uB.name, email: uB.email });

    sharedWsId = (
      await db.workspace.create({
        data: {
          name: `Shared D5 ${suffix}`,
          slug: `shared-d5-${suffix}`,
          type: "SHARED",
          ownerUserId: userAId,
          members: {
            create: [
              { userId: userAId, role: "OWNER", status: "ACTIVE" },
              { userId: userBId, role: "ADMIN", status: "ACTIVE" },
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

  it("blocks stale approval hashes after draft edits and refuses to falsely mark SENT", async () => {
    const draft = await createDraft(sharedWsId, userAId, {
      provider: "manual",
      toAddress: "client@example.com",
      subject: `Update ${suffix}`,
      body: "Initial draft body",
      labels: ["client"],
    });
    const staleHash = draft.approvalHash!;

    const edited = await updateDraft(sharedWsId, userAId, draft.id, {
      body: "Edited draft body",
    });
    expect(edited.approvalHash).not.toBe(staleHash);

    await expect(
      attemptApprovedSendDraft(sharedWsId, userAId, draft.id, staleHash),
    ).rejects.toThrow(/hash mismatch/i);

    const outcome = await attemptApprovedSendDraft(
      sharedWsId,
      userAId,
      draft.id,
      edited.approvalHash!,
    );
    expect(outcome.sent).toBe(false);
    expect(outcome.draft.status).toBe("SEND_BLOCKED_SCOPE");
    expect(outcome.draft.sentProviderMessageId).toBeNull();

    await createFollowUp(sharedWsId, userAId, {
      draftId: draft.id,
      title: `Follow up ${suffix}`,
      provider: "manual",
      dueAt: "2027-02-10",
      timezone: "UTC",
    });
    await createContact(sharedWsId, userAId, {
      name: "Client Contact",
      email: `client-${suffix}@example.com`,
      label: "Client",
      provider: "manual",
    });

    // Shared ADMIN (User B) cannot read User A's private communication records
    const bSnap = await getCommunicationSnapshot(sharedWsId, userBId);
    expect(bSnap.drafts).toHaveLength(0);
    expect(bSnap.followUps).toHaveLength(0);
    expect(bSnap.contacts).toHaveLength(0);
  });

  it("gates sensitive voice commands with hash approval, isolates transcripts, and allows delete", async () => {
    const sensitive = await recordVoiceTranscript(sharedWsId, userAId, {
      language: "en-US",
      transcript: `delete old notes ${suffix}`,
      source: "manual_input",
    });
    expect(sensitive.requiresApproval).toBe(true);
    expect(sensitive.status).toBe("AWAITING_APPROVAL");

    await expect(
      resolveVoiceCommand(sharedWsId, userAId, sensitive.id, {
        approvalHash: "0".repeat(64),
        decision: "confirm",
      }),
    ).rejects.toThrow(/hash mismatch/i);

    // User B cannot see or resolve User A's transcript
    expect((await getVoiceSnapshot(sharedWsId, userBId)).transcripts).toHaveLength(0);
    await expect(
      resolveVoiceCommand(sharedWsId, userBId, sensitive.id, {
        approvalHash: sensitive.approvalHash!,
        decision: "confirm",
      }),
    ).rejects.toThrow(/not found/i);

    const confirmed = await resolveVoiceCommand(sharedWsId, userAId, sensitive.id, {
      approvalHash: sensitive.approvalHash!,
      decision: "confirm",
    });
    expect(confirmed.status).toBe("CONFIRMED");

    await deleteVoiceTranscript(sharedWsId, userAId, sensitive.id);
    const afterDelete = await getVoiceSnapshot(sharedWsId, userAId);
    expect(afterDelete.transcripts.some((t) => t.id === sensitive.id)).toBe(false);
  });
});
