import Link from "next/link";
import {
  ArrowRight,
  CheckSquare,
  Flame,
  FolderKanban,
  Shield,
  Sparkles,
  Target,
} from "lucide-react";
import { requirePageSession } from "@/lib/auth/guard";
import { getMe, listUserSessions } from "@/domains/identity/service";
import { getLocalDateString } from "@/lib/time/recurrence";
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
  const [me, sessions] = await Promise.all([
    getMe(session.userId),
    listUserSessions(session.userId, session.sessionId),
  ]);

  const workspaceIds = me.memberships.map((m) => m.workspace.id);
  const timezone = me.profile?.timezone ?? "UTC";
  const todayLocal = getLocalDateString(new Date(), timezone);

  const [openTasksCount, activeGoalsCount, habitsCompletedToday, recentActivity] =
    await Promise.all([
      db.task.count({
        where: {
          workspaceId: { in: workspaceIds },
          archivedAt: null,
          parentTaskId: null,
          status: { notIn: ["DONE", "CANCELLED"] },
        },
      }),
      db.goal.count({
        where: {
          workspaceId: { in: workspaceIds },
          status: "ACTIVE",
        },
      }),
      db.habitEntry.count({
        where: {
          habit: { workspaceId: { in: workspaceIds }, archivedAt: null },
          localDate: todayLocal,
          status: "COMPLETED",
        },
      }),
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
            Every figure below is computed directly from your persisted PostgreSQL records.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="secondary" size="sm">
            <Link href="/tasks">Open tasks</Link>
          </Button>
          <Button asChild variant="secondary" size="sm">
            <Link href="/goals">View goals</Link>
          </Button>
          <Button asChild variant="primary" size="sm">
            <Link href="/habits">Log habits</Link>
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

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Open tasks"
          value={String(openTasksCount)}
          detail="Active top-level tasks across your workspaces"
          icon={<CheckSquare className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          label="Active goals"
          value={String(activeGoalsCount)}
          detail="Tracked deterministically by milestones, tasks, or targets"
          icon={<Target className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          label="Habits today"
          value={String(habitsCompletedToday)}
          detail={`Logged for ${todayLocal} (${timezone})`}
          icon={<Flame className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          label="Active sessions"
          value={String(sessions.length)}
          detail="Database-backed and immediately revocable"
          icon={<Shield className="h-4 w-4" aria-hidden="true" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Your workspaces</CardTitle>
              <CardDescription>Personal and shared spaces you belong to.</CardDescription>
            </div>
            <Button asChild variant="secondary" size="sm">
              <Link href="/workspaces">
                <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                Manage
              </Link>
            </Button>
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
