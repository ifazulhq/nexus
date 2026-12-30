import { requirePageSession } from "@/lib/auth/guard";
import { ensureUserBootstrapped } from "@/domains/identity/service";
import { listUserWorkspaces } from "@/domains/workspace/service";
import { db } from "@/lib/db";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function AuthenticatedAppLayout({ children }: { children: React.ReactNode }) {
  const session = await requirePageSession("/overview");
  await ensureUserBootstrapped({
    userId: session.userId,
    name: session.name,
    email: session.email,
  });
  const [workspaces, unreadNotifications] = await Promise.all([
    listUserWorkspaces(session.userId),
    db.notification.count({
      where: {
        userId: session.userId,
        dismissedAt: null,
        readAt: null,
      },
    }),
  ]);

  return (
    <AppShell
      user={{ name: session.name, email: session.email }}
      unreadNotifications={unreadNotifications}
      workspaces={workspaces.map((ws) => ({
        id: ws.id,
        name: ws.name,
        type: ws.type,
        role: ws.role,
      }))}
    >
      {children}
    </AppShell>
  );
}
