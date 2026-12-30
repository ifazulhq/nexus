import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api/response";
import { recordActivityEvent, recordAuditEvent } from "@/lib/audit";
import {
  hasRequiredRole,
  normalizeWorkspaceSlug,
  type CreateWorkspaceInput,
  type UpdateWorkspaceInput,
  type WorkspaceRoleValue,
} from "./schemas";

function buildSlug(name: string): string {
  return `${normalizeWorkspaceSlug(name)}-${randomBytes(4).toString("hex")}`;
}

export async function listUserWorkspaces(userId: string) {
  const memberships = await db.workspaceMember.findMany({
    where: {
      userId,
      status: "ACTIVE",
    },
    select: {
      role: true,
      joinedAt: true,
      workspace: {
        select: {
          id: true,
          name: true,
          slug: true,
          type: true,
          ownerUserId: true,
          createdAt: true,
          updatedAt: true,
          _count: {
            select: {
              members: { where: { status: "ACTIVE" } },
            },
          },
        },
      },
    },
    orderBy: [{ workspace: { type: "asc" } }, { joinedAt: "asc" }],
  });

  return memberships.map((m) => ({
    id: m.workspace.id,
    name: m.workspace.name,
    slug: m.workspace.slug,
    type: m.workspace.type,
    role: m.role,
    isOwner: m.workspace.ownerUserId === userId,
    memberCount: m.workspace._count.members,
    joinedAt: m.joinedAt,
    createdAt: m.workspace.createdAt,
    updatedAt: m.workspace.updatedAt,
  }));
}

export async function createWorkspace(
  userId: string,
  input: CreateWorkspaceInput,
  requestId?: string,
) {
  const workspace = await db.workspace.create({
    data: {
      name: input.name,
      slug: buildSlug(input.name),
      type: input.type,
      ownerUserId: userId,
      members: {
        create: {
          userId,
          role: "OWNER",
          status: "ACTIVE",
        },
      },
    },
    select: {
      id: true,
      name: true,
      slug: true,
      type: true,
      ownerUserId: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  await Promise.all([
    recordActivityEvent({
      workspaceId: workspace.id,
      actorUserId: userId,
      action: "workspace.created",
      entityType: "workspace",
      entityId: workspace.id,
      metadata: { type: workspace.type },
    }),
    recordAuditEvent({
      workspaceId: workspace.id,
      actorUserId: userId,
      action: "workspace.created",
      entityType: "workspace",
      entityId: workspace.id,
      result: "SUCCESS",
      requestId,
      metadata: { type: workspace.type },
    }),
  ]);

  return { ...workspace, role: "OWNER" as WorkspaceRoleValue, isOwner: true, memberCount: 1 };
}

export async function getWorkspaceMembership(
  userId: string,
  workspaceId: string,
  minimumRole: WorkspaceRoleValue = "VIEWER",
  requestId?: string,
) {
  const membership = await db.workspaceMember.findUnique({
    where: {
      workspaceId_userId: { workspaceId, userId },
    },
    select: {
      id: true,
      role: true,
      status: true,
      workspace: {
        select: {
          id: true,
          name: true,
          slug: true,
          type: true,
          ownerUserId: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
  });

  if (!membership || membership.status !== "ACTIVE") {
    await recordAuditEvent({
      workspaceId: null,
      actorUserId: userId,
      action: "workspace.access_denied",
      entityType: "workspace",
      entityId: workspaceId,
      result: "DENIED",
      requestId,
      metadata: { reason: "not_active_member" },
    });
    throw new AppError("NOT_FOUND", "Workspace not found.", 404);
  }

  if (!hasRequiredRole(membership.role, minimumRole)) {
    await recordAuditEvent({
      workspaceId: membership.workspace.id,
      actorUserId: userId,
      action: "workspace.role_denied",
      entityType: "workspace",
      entityId: workspaceId,
      result: "DENIED",
      requestId,
      metadata: { requiredRole: minimumRole, actualRole: membership.role },
    });
    throw new AppError(
      "FORBIDDEN",
      "You do not have permission to perform this action in this workspace.",
      403,
    );
  }

  return membership;
}

export async function updateWorkspace(
  userId: string,
  workspaceId: string,
  input: UpdateWorkspaceInput,
  requestId?: string,
) {
  await getWorkspaceMembership(userId, workspaceId, "ADMIN", requestId);

  const updated = await db.workspace.update({
    where: { id: workspaceId },
    data: { name: input.name },
    select: {
      id: true,
      name: true,
      slug: true,
      type: true,
      ownerUserId: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  await Promise.all([
    recordActivityEvent({
      workspaceId,
      actorUserId: userId,
      action: "workspace.updated",
      entityType: "workspace",
      entityId: workspaceId,
      metadata: { fields: Object.keys(input) },
    }),
    recordAuditEvent({
      workspaceId,
      actorUserId: userId,
      action: "workspace.updated",
      entityType: "workspace",
      entityId: workspaceId,
      result: "SUCCESS",
      requestId,
    }),
  ]);

  return updated;
}

export async function listWorkspaceMembers(
  userId: string,
  workspaceId: string,
  requestId?: string,
) {
  await getWorkspaceMembership(userId, workspaceId, "VIEWER", requestId);

  return db.workspaceMember.findMany({
    where: {
      workspaceId,
      status: { in: ["ACTIVE", "INVITED"] },
    },
    select: {
      id: true,
      role: true,
      status: true,
      joinedAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          image: true,
        },
      },
    },
    orderBy: [{ role: "desc" }, { joinedAt: "asc" }],
  });
}
