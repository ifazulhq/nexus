import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ensureUserBootstrapped, revokeUserSession } from "@/domains/identity/service";
import {
  createWorkspace,
  getWorkspaceMembership,
  listWorkspaceMembers,
  updateWorkspace,
} from "@/domains/workspace/service";
import { GET as getMeRoute } from "@/app/api/me/route";
import { GET as getWorkspacesRoute } from "@/app/api/workspaces/route";

describe("Phase A2 workspace isolation & authz (live PostgreSQL)", () => {
  const suffix = randomUUID().slice(0, 8);
  let userAId = "";
  let userBId = "";
  let workspaceAId = "";
  let workspaceBId = "";
  let sharedWorkspaceId = "";
  let sessionBId = "";

  beforeAll(async () => {
    const [userA, userB] = await Promise.all([
      db.user.create({
        data: {
          email: `nexus-a-${suffix}@test.local`,
          name: "User Alpha",
        },
      }),
      db.user.create({
        data: {
          email: `nexus-b-${suffix}@test.local`,
          name: "User Beta",
        },
      }),
    ]);

    userAId = userA.id;
    userBId = userB.id;

    const bootA = await ensureUserBootstrapped({
      userId: userAId,
      name: userA.name,
      email: userA.email,
    });
    const bootARetry = await ensureUserBootstrapped({
      userId: userAId,
      name: userA.name,
      email: userA.email,
    });
    // Idempotency: re-bootstrapping never duplicates the personal workspace
    expect(bootARetry.personalWorkspaceId).toBe(bootA.personalWorkspaceId);
    workspaceAId = bootA.personalWorkspaceId;

    const bootB = await ensureUserBootstrapped({
      userId: userBId,
      name: userB.name,
      email: userB.email,
    });
    workspaceBId = bootB.personalWorkspaceId;

    const shared = await createWorkspace(userAId, {
      name: `Shared-${suffix}`,
      type: "SHARED",
    });
    sharedWorkspaceId = shared.id;

    // Add User B as VIEWER on the shared workspace
    await db.workspaceMember.create({
      data: {
        workspaceId: sharedWorkspaceId,
        userId: userBId,
        role: "VIEWER",
        status: "ACTIVE",
      },
    });

    const sessionB = await db.session.create({
      data: {
        userId: userBId,
        token: `tok-${randomUUID()}`,
        expiresAt: new Date(Date.now() + 60_000 * 60),
      },
    });
    sessionBId = sessionB.id;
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

  it("rejects unauthenticated requests to /api/me and /api/workspaces with 401", async () => {
    const meRes = await getMeRoute(new Request("http://127.0.0.1:3011/api/me"));
    expect(meRes.status).toBe(401);
    const meJson = await meRes.json();
    expect(meJson.error.code).toBe("UNAUTHORIZED");

    const wsRes = await getWorkspacesRoute(new Request("http://127.0.0.1:3011/api/workspaces"));
    expect(wsRes.status).toBe(401);
  });

  it("prevents User A from accessing User B's personal workspace by ID", async () => {
    await expect(getWorkspaceMembership(userAId, workspaceBId, "VIEWER")).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    });
    await expect(
      updateWorkspace(userAId, workspaceBId, { name: "Hijacked" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 });
    await expect(listWorkspaceMembers(userAId, workspaceBId)).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    });

    const deniedAudit = await db.auditLog.findFirst({
      where: {
        actorUserId: userAId,
        entityId: workspaceBId,
        result: "DENIED",
      },
    });
    expect(deniedAudit).not.toBeNull();
  });

  it("enforces role permissions on shared workspaces (VIEWER can read, cannot rename)", async () => {
    const members = await listWorkspaceMembers(userBId, sharedWorkspaceId);
    expect(members.length).toBe(2);

    await expect(
      updateWorkspace(userBId, sharedWorkspaceId, { name: "Unauthorized Rename" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 });

    const renamed = await updateWorkspace(userAId, sharedWorkspaceId, {
      name: `Shared-Renamed-${suffix}`,
    });
    expect(renamed.name).toBe(`Shared-Renamed-${suffix}`);
  });

  it("revokes only a user's own sessions and prevents cross-user revocation", async () => {
    await expect(revokeUserSession(userAId, sessionBId)).rejects.toMatchObject({
      code: "NOT_FOUND",
      statusCode: 404,
    });

    const stillExists = await db.session.findUnique({ where: { id: sessionBId } });
    expect(stillExists).not.toBeNull();

    await revokeUserSession(userBId, sessionBId);
    const removed = await db.session.findUnique({ where: { id: sessionBId } });
    expect(removed).toBeNull();
  });

  it("keeps personal workspace ownership distinct from User B", async () => {
    const membershipA = await getWorkspaceMembership(userAId, workspaceAId, "OWNER");
    expect(membershipA.workspace.type).toBe("PERSONAL");
    expect(membershipA.role).toBe("OWNER");
  });
});
