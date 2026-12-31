import { randomBytes } from "node:crypto";
import type { InvitationStatus, WorkspaceRole } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordActivityEvent, recordAuditEvent } from "@/lib/audit";
import { sha256Hex } from "@/lib/crypto/envelope";
import { getWorkspaceMembership } from "@/domains/workspace/service";

function serializeInvitation(row: {
  id: string;
  workspaceId: string;
  email: string;
  role: WorkspaceRole;
  status: InvitationStatus;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  workspace?: { id: string; name: string; type: string };
  invitedBy?: { id: string; name: string };
}) {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    ...(row.workspace ? { workspaceName: row.workspace.name } : {}),
    ...(row.invitedBy ? { invitedByName: row.invitedBy.name } : {}),
    email: row.email,
    role: row.role,
    status: row.status,
    expiresAt: row.expiresAt.toISOString(),
    acceptedAt: row.acceptedAt ? row.acceptedAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

async function expireStaleInvitations(workspaceId?: string) {
  const now = new Date();
  await db.workspaceInvitation.updateMany({
    where: {
      ...(workspaceId ? { workspaceId } : {}),
      status: "PENDING",
      expiresAt: { lte: now },
    },
    data: { status: "EXPIRED" },
  });
}

export async function createWorkspaceInvitation(input: {
  actorUserId: string;
  workspaceId: string;
  email: string;
  role: "ADMIN" | "MEMBER" | "VIEWER";
  expiresInDays?: number;
  requestId?: string;
}) {
  const membership = await getWorkspaceMembership(
    input.actorUserId,
    input.workspaceId,
    "ADMIN",
    input.requestId,
  );
  if (membership.workspace.type !== "SHARED") {
    throw new AppError(
      "CONFLICT",
      "Personal workspaces remain strictly private. Create a shared workspace to invite members.",
      409,
    );
  }
  // Only OWNER may invite someone directly as ADMIN
  if (input.role === "ADMIN" && membership.role !== "OWNER") {
    throw new AppError("FORBIDDEN", "Only the workspace owner can invite an Admin.", 403);
  }

  const normalizedEmail = input.email.trim().toLowerCase();
  const existingUser = await db.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });
  if (existingUser) {
    const existingMember = await db.workspaceMember.findUnique({
      where: {
        workspaceId_userId: { workspaceId: input.workspaceId, userId: existingUser.id },
      },
      select: { status: true },
    });
    if (existingMember?.status === "ACTIVE") {
      throw new AppError("CONFLICT", "That user is already an active member.", 409);
    }
  }

  const rawToken = `inv_${randomBytes(24).toString("base64url")}`;
  const tokenHash = sha256Hex(rawToken);
  const days = Math.max(1, Math.min(30, input.expiresInDays ?? 7));
  const expiresAt = new Date(Date.now() + days * 86_400_000);

  const created = await db.workspaceInvitation.create({
    data: {
      workspaceId: input.workspaceId,
      invitedByUserId: input.actorUserId,
      email: normalizedEmail,
      role: input.role,
      tokenHash,
      status: "PENDING",
      expiresAt,
    },
    include: {
      workspace: { select: { id: true, name: true, type: true } },
      invitedBy: { select: { id: true, name: true } },
    },
  });

  await Promise.all([
    recordActivityEvent({
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      action: "workspace.invitation.created",
      entityType: "workspace_invitation",
      entityId: created.id,
      metadata: { role: input.role },
    }),
    recordAuditEvent({
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      action: "workspace.invitation.created",
      entityType: "workspace_invitation",
      entityId: created.id,
      result: "SUCCESS",
      requestId: input.requestId,
      metadata: { role: input.role },
    }),
  ]);

  return {
    invitation: serializeInvitation(created),
    // Returned strictly once at creation time; database stores only SHA-256 hash.
    inviteToken: rawToken,
    acceptUrl: `/workspaces?invite=${encodeURIComponent(rawToken)}`,
  };
}

export async function listWorkspaceInvitations(
  actorUserId: string,
  workspaceId: string,
  requestId?: string,
) {
  await getWorkspaceMembership(actorUserId, workspaceId, "ADMIN", requestId);
  await expireStaleInvitations(workspaceId);

  const rows = await db.workspaceInvitation.findMany({
    where: { workspaceId },
    include: {
      invitedBy: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return rows.map(serializeInvitation);
}

export async function listMyPendingInvitations(email: string) {
  await expireStaleInvitations();
  const normalized = email.trim().toLowerCase();
  const rows = await db.workspaceInvitation.findMany({
    where: {
      email: normalized,
      status: "PENDING",
      expiresAt: { gt: new Date() },
    },
    include: {
      workspace: { select: { id: true, name: true, type: true } },
      invitedBy: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 25,
  });
  return rows.map(serializeInvitation);
}

export async function acceptWorkspaceInvitation(input: {
  userId: string;
  userEmail: string;
  token: string;
  requestId?: string;
}) {
  await expireStaleInvitations();
  const tokenHash = sha256Hex(input.token.trim());
  const invitation = await db.workspaceInvitation.findUnique({
    where: { tokenHash },
    include: {
      workspace: { select: { id: true, name: true, type: true } },
    },
  });

  if (!invitation) {
    throw new AppError("NOT_FOUND", "Invitation token is invalid.", 404);
  }
  if (invitation.status !== "PENDING") {
    throw new AppError(
      "CONFLICT",
      `Invitation is already ${invitation.status.toLowerCase()}.`,
      409,
    );
  }
  if (invitation.expiresAt.getTime() <= Date.now()) {
    await db.workspaceInvitation.update({
      where: { id: invitation.id },
      data: { status: "EXPIRED" },
    });
    throw new AppError("CONFLICT", "Invitation has expired.", 409);
  }
  if (invitation.email !== input.userEmail.trim().toLowerCase()) {
    throw new AppError(
      "FORBIDDEN",
      "This invitation was issued for a different email address.",
      403,
    );
  }

  const claimed = await db.workspaceInvitation.updateMany({
    where: { id: invitation.id, status: "PENDING" },
    data: {
      status: "ACCEPTED",
      acceptedByUserId: input.userId,
      acceptedAt: new Date(),
    },
  });
  if (claimed.count !== 1) {
    throw new AppError("CONFLICT", "Invitation was already processed.", 409);
  }

  const membership = await db.workspaceMember.upsert({
    where: {
      workspaceId_userId: { workspaceId: invitation.workspaceId, userId: input.userId },
    },
    update: {
      role: invitation.role,
      status: "ACTIVE",
      joinedAt: new Date(),
    },
    create: {
      workspaceId: invitation.workspaceId,
      userId: input.userId,
      role: invitation.role,
      status: "ACTIVE",
    },
  });

  await Promise.all([
    db.notification.create({
      data: {
        workspaceId: invitation.workspaceId,
        userId: input.userId,
        category: "SHARED_WORKSPACE",
        title: `Joined ${invitation.workspace.name}`,
        body: `Your role is ${invitation.role}. Personal finance, private notes, and AI history remain isolated.`,
        deepLink: "/workspaces",
        idempotencyKey: `ws-join:${invitation.id}:${input.userId}`,
      },
    }),
    recordActivityEvent({
      workspaceId: invitation.workspaceId,
      actorUserId: input.userId,
      action: "workspace.member.joined",
      entityType: "workspace_member",
      entityId: membership.id,
      metadata: { role: invitation.role },
    }),
    recordAuditEvent({
      workspaceId: invitation.workspaceId,
      actorUserId: input.userId,
      action: "workspace.invitation.accepted",
      entityType: "workspace_invitation",
      entityId: invitation.id,
      result: "SUCCESS",
      requestId: input.requestId,
    }),
  ]);

  return {
    workspaceId: invitation.workspaceId,
    workspaceName: invitation.workspace.name,
    role: membership.role,
  };
}

export async function revokeWorkspaceInvitation(input: {
  actorUserId: string;
  workspaceId: string;
  invitationId: string;
  requestId?: string;
}) {
  await getWorkspaceMembership(input.actorUserId, input.workspaceId, "ADMIN", input.requestId);
  const inv = await db.workspaceInvitation.findFirst({
    where: { id: input.invitationId, workspaceId: input.workspaceId },
  });
  if (!inv) throw new AppError("NOT_FOUND", "Invitation not found.", 404);
  if (inv.status !== "PENDING") {
    throw new AppError("CONFLICT", `Invitation is already ${inv.status.toLowerCase()}.`, 409);
  }

  const updated = await db.workspaceInvitation.update({
    where: { id: inv.id },
    data: { status: "REVOKED", revokedAt: new Date() },
  });

  await recordAuditEvent({
    workspaceId: input.workspaceId,
    actorUserId: input.actorUserId,
    action: "workspace.invitation.revoked",
    entityType: "workspace_invitation",
    entityId: inv.id,
    result: "SUCCESS",
    requestId: input.requestId,
  });

  return serializeInvitation(updated);
}

export async function updateWorkspaceMemberRole(input: {
  actorUserId: string;
  workspaceId: string;
  memberId: string;
  role: "ADMIN" | "MEMBER" | "VIEWER";
  requestId?: string;
}) {
  const actor = await getWorkspaceMembership(
    input.actorUserId,
    input.workspaceId,
    "OWNER",
    input.requestId,
  );
  if (actor.workspace.type !== "SHARED") {
    throw new AppError("CONFLICT", "Cannot change roles inside a personal workspace.", 409);
  }

  const target = await db.workspaceMember.findFirst({
    where: { id: input.memberId, workspaceId: input.workspaceId, status: "ACTIVE" },
  });
  if (!target) throw new AppError("NOT_FOUND", "Active member not found.", 404);
  if (target.role === "OWNER") {
    throw new AppError(
      "CONFLICT",
      "Use ownership transfer to change the workspace owner role.",
      409,
    );
  }

  const updated = await db.workspaceMember.update({
    where: { id: target.id },
    data: { role: input.role },
    include: { user: { select: { id: true, name: true, email: true } } },
  });

  await Promise.all([
    recordActivityEvent({
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      action: "workspace.member.role_updated",
      entityType: "workspace_member",
      entityId: target.id,
      metadata: { fromRole: target.role, toRole: input.role },
    }),
    recordAuditEvent({
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      action: "workspace.member.role_updated",
      entityType: "workspace_member",
      entityId: target.id,
      result: "SUCCESS",
      requestId: input.requestId,
      metadata: { fromRole: target.role, toRole: input.role },
    }),
  ]);

  return updated;
}

export async function removeWorkspaceMember(input: {
  actorUserId: string;
  workspaceId: string;
  memberId: string;
  requestId?: string;
}) {
  const actor = await getWorkspaceMembership(
    input.actorUserId,
    input.workspaceId,
    "VIEWER",
    input.requestId,
  );
  const target = await db.workspaceMember.findFirst({
    where: { id: input.memberId, workspaceId: input.workspaceId, status: "ACTIVE" },
  });
  if (!target) throw new AppError("NOT_FOUND", "Active member not found.", 404);
  if (target.role === "OWNER") {
    throw new AppError(
      "CONFLICT",
      "Transfer ownership before removing or leaving as the workspace owner.",
      409,
    );
  }

  const isSelf = target.userId === input.actorUserId;
  if (!isSelf) {
    if (actor.role !== "OWNER" && actor.role !== "ADMIN") {
      throw new AppError("FORBIDDEN", "Only Owners and Admins can remove members.", 403);
    }
    if (target.role === "ADMIN" && actor.role !== "OWNER") {
      throw new AppError("FORBIDDEN", "Only the workspace Owner can remove an Admin.", 403);
    }
  }

  await db.workspaceMember.update({
    where: { id: target.id },
    data: { status: "REMOVED" },
  });

  await Promise.all([
    recordActivityEvent({
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      action: isSelf ? "workspace.member.left" : "workspace.member.removed",
      entityType: "workspace_member",
      entityId: target.id,
      metadata: { removedRole: target.role },
    }),
    recordAuditEvent({
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      action: isSelf ? "workspace.member.left" : "workspace.member.removed",
      entityType: "workspace_member",
      entityId: target.id,
      result: "SUCCESS",
      requestId: input.requestId,
      metadata: { removedRole: target.role },
    }),
  ]);

  return { removed: true, memberId: target.id };
}

export async function transferWorkspaceOwnership(input: {
  actorUserId: string;
  workspaceId: string;
  newOwnerUserId: string;
  requestId?: string;
}) {
  const actor = await getWorkspaceMembership(
    input.actorUserId,
    input.workspaceId,
    "OWNER",
    input.requestId,
  );
  if (actor.workspace.type !== "SHARED") {
    throw new AppError("CONFLICT", "Cannot transfer ownership of a personal workspace.", 409);
  }
  if (input.newOwnerUserId === input.actorUserId) {
    throw new AppError("VALIDATION_ERROR", "Select a different member as the new owner.", 400);
  }

  const target = await db.workspaceMember.findUnique({
    where: {
      workspaceId_userId: { workspaceId: input.workspaceId, userId: input.newOwnerUserId },
    },
  });
  if (!target || target.status !== "ACTIVE") {
    throw new AppError("NOT_FOUND", "Target user is not an active workspace member.", 404);
  }

  await db.$transaction([
    db.workspace.update({
      where: { id: input.workspaceId },
      data: { ownerUserId: input.newOwnerUserId },
    }),
    db.workspaceMember.update({
      where: { id: target.id },
      data: { role: "OWNER" },
    }),
    db.workspaceMember.update({
      where: { id: actor.id },
      data: { role: "ADMIN" },
    }),
  ]);

  await Promise.all([
    recordActivityEvent({
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      action: "workspace.ownership_transferred",
      entityType: "workspace",
      entityId: input.workspaceId,
      metadata: { newOwnerUserId: input.newOwnerUserId },
    }),
    recordAuditEvent({
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      action: "workspace.ownership_transferred",
      entityType: "workspace",
      entityId: input.workspaceId,
      result: "SUCCESS",
      requestId: input.requestId,
      metadata: { newOwnerUserId: input.newOwnerUserId },
    }),
  ]);

  return { transferred: true, newOwnerUserId: input.newOwnerUserId };
}

export async function listSharedActivityFeed(
  actorUserId: string,
  workspaceId: string,
  sinceIso?: string,
) {
  await getWorkspaceMembership(actorUserId, workspaceId, "VIEWER");
  const sinceDate = sinceIso && !Number.isNaN(Date.parse(sinceIso)) ? new Date(sinceIso) : null;

  const rows = await db.activityEvent.findMany({
    where: {
      workspaceId,
      ...(sinceDate ? { createdAt: { gt: sinceDate } } : {}),
    },
    include: {
      actor: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 30,
  });

  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    entityType: r.entityType,
    entityId: r.entityId,
    actorName: r.actor?.name ?? "System",
    createdAt: r.createdAt.toISOString(),
  }));
}
