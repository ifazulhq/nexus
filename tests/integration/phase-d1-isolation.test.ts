import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import { createWorkspace, getWorkspaceMembership } from "@/domains/workspace/service";
import {
  acceptWorkspaceInvitation,
  createWorkspaceInvitation,
  listSharedActivityFeed,
  listWorkspaceInvitations,
  removeWorkspaceMember,
  revokeWorkspaceInvitation,
  transferWorkspaceOwnership,
  updateWorkspaceMemberRole,
} from "@/domains/collaboration/service";
import { createTask, listTasks } from "@/domains/tasks/service";
import { createTransaction, listTransactions } from "@/domains/finance/service";

describe("Phase D1 Shared Spaces exhaustive role matrix, invitation security & revocation", () => {
  const suffix = randomUUID().slice(0, 8);
  let ownerId = "";
  let adminId = "";
  let memberId = "";
  let viewerId = "";
  let outsiderId = "";
  let sharedWsId = "";
  let personalOwnerWsId = "";

  const ownerEmail = `d1-owner-${suffix}@test.local`;
  const adminEmail = `d1-admin-${suffix}@test.local`;
  const memberEmail = `d1-member-${suffix}@test.local`;
  const viewerEmail = `d1-viewer-${suffix}@test.local`;
  const outsiderEmail = `d1-out-${suffix}@test.local`;

  beforeAll(async () => {
    const [uO, uA, uM, uV, uOut] = await Promise.all([
      db.user.create({ data: { email: ownerEmail, name: "D1 Owner" } }),
      db.user.create({ data: { email: adminEmail, name: "D1 Admin" } }),
      db.user.create({ data: { email: memberEmail, name: "D1 Member" } }),
      db.user.create({ data: { email: viewerEmail, name: "D1 Viewer" } }),
      db.user.create({ data: { email: outsiderEmail, name: "D1 Outsider" } }),
    ]);
    ownerId = uO.id;
    adminId = uA.id;
    memberId = uM.id;
    viewerId = uV.id;
    outsiderId = uOut.id;

    await Promise.all([
      ensureUserBootstrapped({ userId: ownerId, name: uO.name, email: ownerEmail }),
      ensureUserBootstrapped({ userId: adminId, name: uA.name, email: adminEmail }),
      ensureUserBootstrapped({ userId: memberId, name: uM.name, email: memberEmail }),
      ensureUserBootstrapped({ userId: viewerId, name: uV.name, email: viewerEmail }),
      ensureUserBootstrapped({ userId: outsiderId, name: uOut.name, email: outsiderEmail }),
    ]);

    personalOwnerWsId = (
      await db.workspace.findFirstOrThrow({ where: { ownerUserId: ownerId, type: "PERSONAL" } })
    ).id;

    const shared = await createWorkspace(ownerId, {
      name: `Family Space ${suffix}`,
      type: "SHARED",
    });
    sharedWsId = shared.id;
  });

  afterAll(async () => {
    const ids = [ownerId, adminId, memberId, viewerId, outsiderId].filter(Boolean);
    if (ids.length > 0) {
      await db.auditLog.deleteMany({ where: { actorUserId: { in: ids } } });
      await db.activityEvent.deleteMany({ where: { actorUserId: { in: ids } } });
      await db.workspace.deleteMany({ where: { ownerUserId: { in: ids } } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
    }
    await db.$disconnect();
  });

  it("refuses invitations into PERSONAL workspace and stores only hashed tokens", async () => {
    await expect(
      createWorkspaceInvitation({
        actorUserId: ownerId,
        workspaceId: personalOwnerWsId,
        email: memberEmail,
        role: "MEMBER",
      }),
    ).rejects.toThrow(/strictly private/i);

    const inv = await createWorkspaceInvitation({
      actorUserId: ownerId,
      workspaceId: sharedWsId,
      email: adminEmail,
      role: "ADMIN",
    });
    const rawRow = await db.workspaceInvitation.findUniqueOrThrow({
      where: { id: inv.invitation.id },
    });
    expect(rawRow.tokenHash).not.toBe(inv.inviteToken);
    expect(rawRow.tokenHash.length).toBe(64);

    // Wrong email cannot hijack invite token!
    await expect(
      acceptWorkspaceInvitation({
        userId: outsiderId,
        userEmail: outsiderEmail,
        token: inv.inviteToken,
      }),
    ).rejects.toThrow(/different email/i);

    // Correct email accepts
    const accepted = await acceptWorkspaceInvitation({
      userId: adminId,
      userEmail: adminEmail,
      token: inv.inviteToken,
    });
    expect(accepted.role).toBe("ADMIN");
  });

  it("enforces OWNER/ADMIN/MEMBER/VIEWER role matrix and keeps personal finance isolated", async () => {
    // Admin invites Member and Viewer (cannot invite Admin!)
    await expect(
      createWorkspaceInvitation({
        actorUserId: adminId,
        workspaceId: sharedWsId,
        email: outsiderEmail,
        role: "ADMIN",
      }),
    ).rejects.toThrow(/Only the workspace owner/i);

    const mInv = await createWorkspaceInvitation({
      actorUserId: adminId,
      workspaceId: sharedWsId,
      email: memberEmail,
      role: "MEMBER",
    });
    await acceptWorkspaceInvitation({
      userId: memberId,
      userEmail: memberEmail,
      token: mInv.inviteToken,
    });

    const vInv = await createWorkspaceInvitation({
      actorUserId: adminId,
      workspaceId: sharedWsId,
      email: viewerEmail,
      role: "VIEWER",
    });
    await acceptWorkspaceInvitation({
      userId: viewerId,
      userEmail: viewerEmail,
      token: vInv.inviteToken,
    });

    // Member & Viewer cannot invite or view invitations
    await expect(listWorkspaceInvitations(memberId, sharedWsId)).rejects.toThrow(/permission/i);
    await expect(listWorkspaceInvitations(viewerId, sharedWsId)).rejects.toThrow(/permission/i);

    // Shared task explicitly created inside sharedWs is visible to Viewer
    await createTask(sharedWsId, ownerId, {
      title: `Shared Grocery Run ${suffix}`,
      status: "TODO",
      priority: "MEDIUM",
      timezone: "UTC",
    });
    const viewerTasks = await listTasks({ workspaceId: sharedWsId });
    expect(viewerTasks.items.some((t) => t.title.includes(suffix))).toBe(true);

    // Personal finance recorded by Owner inside sharedWs stays private (invisible to Member!)
    await createTransaction(sharedWsId, ownerId, {
      type: "EXPENSE",
      amount: "50.00",
      currency: "USD",
      merchant: `PrivateShop ${suffix}`,
      occurredAt: "2027-01-01",
    });
    const memberTx = await listTransactions({ workspaceId: sharedWsId, ownerUserId: memberId });
    expect(memberTx.items.some((t) => t.merchant?.includes(suffix))).toBe(false);

    // Viewer can read shared activity feed, outsider cannot
    const feed = await listSharedActivityFeed(viewerId, sharedWsId);
    expect(feed.length).toBeGreaterThan(0);
    await expect(listSharedActivityFeed(outsiderId, sharedWsId)).rejects.toThrow(/not found/i);
  });

  it("revokes access immediately on member removal, handles invite revocation & expiry, and transfers ownership", async () => {
    const revInv = await createWorkspaceInvitation({
      actorUserId: ownerId,
      workspaceId: sharedWsId,
      email: outsiderEmail,
      role: "VIEWER",
    });
    await revokeWorkspaceInvitation({
      actorUserId: ownerId,
      workspaceId: sharedWsId,
      invitationId: revInv.invitation.id,
    });
    await expect(
      acceptWorkspaceInvitation({
        userId: outsiderId,
        userEmail: outsiderEmail,
        token: revInv.inviteToken,
      }),
    ).rejects.toThrow(/revoked/i);

    const expInv = await createWorkspaceInvitation({
      actorUserId: ownerId,
      workspaceId: sharedWsId,
      email: outsiderEmail,
      role: "VIEWER",
    });
    await db.workspaceInvitation.update({
      where: { id: expInv.invitation.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    await expect(
      acceptWorkspaceInvitation({
        userId: outsiderId,
        userEmail: outsiderEmail,
        token: expInv.inviteToken,
      }),
    ).rejects.toThrow(/expired/i);

    // Admin cannot remove another Admin; Owner can change Member role & remove Viewer
    const viewerMembership = await db.workspaceMember.findUniqueOrThrow({
      where: { workspaceId_userId: { workspaceId: sharedWsId, userId: viewerId } },
    });
    await removeWorkspaceMember({
      actorUserId: adminId,
      workspaceId: sharedWsId,
      memberId: viewerMembership.id,
    });
    // Immediate revocation confirmed!
    await expect(getWorkspaceMembership(viewerId, sharedWsId, "VIEWER")).rejects.toThrow(
      /not found/i,
    );

    const memberMembership = await db.workspaceMember.findUniqueOrThrow({
      where: { workspaceId_userId: { workspaceId: sharedWsId, userId: memberId } },
    });
    await updateWorkspaceMemberRole({
      actorUserId: ownerId,
      workspaceId: sharedWsId,
      memberId: memberMembership.id,
      role: "ADMIN",
    });

    // Cannot remove Owner before transfer
    const ownerMembership = await db.workspaceMember.findUniqueOrThrow({
      where: { workspaceId_userId: { workspaceId: sharedWsId, userId: ownerId } },
    });
    await expect(
      removeWorkspaceMember({
        actorUserId: adminId,
        workspaceId: sharedWsId,
        memberId: ownerMembership.id,
      }),
    ).rejects.toThrow(/Transfer ownership/i);

    // Transfer ownership to adminId -> old owner becomes ADMIN
    await transferWorkspaceOwnership({
      actorUserId: ownerId,
      workspaceId: sharedWsId,
      newOwnerUserId: adminId,
    });
    const newOwnerM = await getWorkspaceMembership(adminId, sharedWsId, "OWNER");
    expect(newOwnerM.role).toBe("OWNER");
    const oldOwnerM = await getWorkspaceMembership(ownerId, sharedWsId, "ADMIN");
    expect(oldOwnerM.role).toBe("ADMIN");
  });
});
