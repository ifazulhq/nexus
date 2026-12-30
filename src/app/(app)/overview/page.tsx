import Link from "next/link";
import { ArrowRight, FolderKanban, Shield, Sparkles } from "lucide-react";
import { requirePageSession } from "@/lib/auth/guard";
import { getMe, listUserSessions } from "@/domains/identity/service";
import { db } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  StatCard,
} from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const session = await requirePageSession("/overview");
  const [me, sessions, recentActivity] = await Promise.all([
    getMe(session.userId),
    listUserSessions(session.userId, session.sessionId),
    db.activityEvent.findMany({
      where: {
        actorUserId: session.userId,
      },
      select: {
        id: true,
        action: true,
        entityType: true,
        createdAt: true,
        workspace: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
  ]);

  const onboardingDone = Boolean(me.profile?.onboardingCompletedAt);
  const displayName = me.profile?.displayName ?? me.name;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Welcome, {displayName}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Phase A2 identity, sessions, and workspace isolation are active. All metrics below come
            directly from your database records.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="secondary" size="sm">
            <Link href="/workspaces">Manage workspaces</Link>
          </Button>
          <Button asChild variant="primary" size="sm">
            <Link href="/settings">Settings & security</Link>
          </Button>
        </div>
      </div>

      {!onboardingDone ? (
        <Card className="border-[#c7d2fe] bg-[var(--accent-soft)]">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-4">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-[var(--accent-solid)]" aria-hidden="true" />
                Finish setting up your workspace
              </CardTitle>
              <CardDescription className="mt-1 text-[var(--text-primary)]/80">
                Complete the 9-step onboarding to save your timezone, date format, preferred
                modules, and AI permission acknowledgement.
              </CardDescription>
            </div>
            <Button asChild size="sm">
              <Link href="/onboarding">
                Continue onboarding
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Active workspaces"
          value={String(me.memberships.length)}
          detail="Strictly isolated via server-side membership checks"
          icon={<FolderKanban className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          label="Active sessions"
          value={String(sessions.length)}
          detail="Database-backed and immediately revocable"
          icon={<Shield className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          label="Timezone & locale"
          value={me.profile?.timezone ?? "UTC"}
          detail={`${me.profile?.locale ?? "en-US"} · ${me.profile?.timeFormat === "HOUR_12" ? "12-hour" : "24-hour"}`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Your workspaces</CardTitle>
            <CardDescription>Personal and shared spaces you belong to.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            {me.memberships.map((m) => (
              <div
                key={m.workspace.id}
                className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5"
              >
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    {m.workspace.name}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {m.workspace.type === "PERSONAL"
                      ? "Private personal workspace"
                      : "Shared workspace"}
                  </p>
                </div>
                <Badge variant={m.workspace.type === "PERSONAL" ? "accent" : "neutral"}>
                  {m.role}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent activity</CardTitle>
            <CardDescription>Recorded events from your authorized workspaces.</CardDescription>
          </CardHeader>
          <CardContent>
            {recentActivity.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">No activity recorded yet.</p>
            ) : (
              <ul className="divide-y divide-[var(--border)] text-sm">
                {recentActivity.map((event) => (
                  <li key={event.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">{event.action}</p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {event.workspace.name} · {event.entityType}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-xs text-[var(--text-tertiary)] tabular-nums">
                      {event.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
