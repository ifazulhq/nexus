import { existsSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";

async function globalTeardown() {
  const metaFile = resolve(process.cwd(), "test-results/.auth/user.meta.json");
  if (!existsSync(metaFile)) return;

  const { email } = JSON.parse(readFileSync(metaFile, "utf8")) as { email?: string };
  if (!email) return;

  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (user) {
      await prisma.auditLog.deleteMany({ where: { actorUserId: user.id } });
      await prisma.activityEvent.deleteMany({ where: { actorUserId: user.id } });
      await prisma.workspace.deleteMany({ where: { ownerUserId: user.id } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  } finally {
    await prisma.$disconnect();
    rmSync(resolve(process.cwd(), "test-results/.auth"), { recursive: true, force: true });
  }
}

export default globalTeardown;
