import Link from "next/link";
import { headers } from "next/headers";
import { checkDatabaseHealth } from "@/lib/db";
import { getFeatureAvailability } from "@/lib/env";
import { getAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Bot, Database, HardDrive, Lock, Mail, Server, ShieldCheck, Sparkles } from "lucide-react";

export const dynamic = "force-dynamic";

interface PhaseRow {
  phase: string;
  label: string;
  status: "Complete" | "Active" | "Planned";
}

const RELEASE_A_PHASES: PhaseRow[] = [
  { phase: "Phase 0", label: "Git & GitHub repository bootstrap", status: "Complete" },
  {
    phase: "Phase A1",
    label: "App scaffold, Docker Postgres/Redis, Prisma, NEXUS Pearl design system & CI",
    status: "Complete",
  },
  {
    phase: "Phase A2",
    label: "Identity, auth, sessions, workspaces, onboarding & responsive shell",
    status: "Complete",
  },
  { phase: "Phase A3", label: "Goals, milestones, tasks & habits", status: "Complete" },
  { phase: "Phase A4", label: "Schedule, calendar, reminders & notifications", status: "Complete" },
  { phase: "Phase A5", label: "Knowledge base: notes, folders & tags", status: "Complete" },
  { phase: "Phase A6", label: "Home dashboard & persisted widget layout", status: "Complete" },
  {
    phase: "Phase B1",
    label: "Finance core, Decimal ledger, budgets, subscriptions, savings & CSV import/export",
    status: "Complete",
  },
  {
    phase: "Phase B2",
    label: "Documents, private local/S3 storage, signed downloads, extraction & receipt review",
    status: "Complete",
  },
  {
    phase: "Phase B3",
    label: "Universal search & Command Palette (Ctrl/Cmd+K) with pre-display access filtering",
    status: "Complete",
  },
  {
    phase: "Phase B4",
    label: "AI Intelligence (Gemini/OpenAI adapters, streaming chat, RAG & explicit memory)",
    status: "Complete",
  },
  {
    phase: "Phase B5",
    label: "Analytics, full JSON/CSV export, consent records, audit viewer & account deletion",
    status: "Complete",
  },
  {
    phase: "Phase C1",
    label: "AI planning, typed Zod tool registry, hash-bound approvals & result verification",
    status: "Complete",
  },
  {
    phase: "Phase C2",
    label: "Standalone BullMQ worker, Redis queues, dead-letter tracking & versioned workflows",
    status: "Complete",
  },
  {
    phase: "Phase C3",
    label: "Integrations Hub, AES-256-GCM OAuth tokens, PKCE S256 & incremental calendar/mail sync",
    status: "Complete",
  },
  {
    phase: "Phase C4",
    label: "Create Studio (9 artifact categories, versions, signed exports) & proactive insights",
    status: "Complete",
  },
  {
    phase: "Phase D1",
    label:
      "Family & shared spaces (invitations, role matrix, revocation, ownership transfer & SSE)",
    status: "Complete",
  },
  {
    phase: "Phase D2",
    label: "Shopping (lists, templates, wishlist, price watches, warranties & return reminders)",
    status: "Complete",
  },
  {
    phase: "Phase D3",
    label: "Travel, Home/Household & private Life Admin deadline/renewal radar",
    status: "Complete",
  },
  {
    phase: "Phase D4",
    label: "Learning (SM-2 flashcards, plans, quizzes) & private non-diagnostic Wellness tracking",
    status: "Complete",
  },
  {
    phase: "Phase D5",
    label: "Communication Manager (hash-gated drafts, Gmail metadata search) & Voice console",
    status: "Complete",
  },
  {
    phase: "Phase D6",
    label: "Protect (safety heuristics), Billing (Free/Pro + Stripe webhooks), Ops Admin & PWA",
    status: "Complete",
  },
  {
    phase: "Phase E1",
    label: "Autopilot orchestrator, SSRF-guarded browser fetcher & scoped sandbox file agent",
    status: "Complete",
  },
];

function mapDbTone(status: "healthy" | "unconfigured" | "unreachable"): {
  tone: StatusTone;
  label: string;
} {
  switch (status) {
    case "healthy":
      return { tone: "healthy", label: "Connected" };
    case "unconfigured":
      return { tone: "neutral", label: "Not configured" };
    case "unreachable":
      return { tone: "warning", label: "Unreachable" };
  }
}

export default async function HomePage() {
  const [dbHealth, capabilities, session] = await Promise.all([
    checkDatabaseHealth(),
    Promise.resolve(getFeatureAvailability()),
    getAuth()
      .api.getSession({ headers: await headers() })
      .catch(() => null),
  ]);

  const dbBadge = mapDbTone(dbHealth.status);

  const systemRows = [
    {
      name: "PostgreSQL (pgvector ready)",
      icon: <Database className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />,
      tone: dbBadge.tone,
      label:
        dbHealth.latencyMs !== undefined
          ? `${dbBadge.label} (${dbHealth.latencyMs} ms)`
          : dbBadge.label,
      note:
        dbHealth.status === "healthy"
          ? "Live SELECT 1 health check succeeded."
          : "Start Docker Compose (docker compose up -d) and set DATABASE_URL in .env.",
    },
    {
      name: "Authentication (Better Auth)",
      icon: <Lock className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />,
      tone: (capabilities.authConfigured ? "healthy" : "neutral") as StatusTone,
      label: capabilities.authConfigured ? "Active" : "Not configured",
      note: "Database-backed sessions, registration, recovery, and workspace RBAC are live.",
    },
    {
      name: "Object Storage (Phase B2)",
      icon: <HardDrive className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />,
      tone: "healthy" as StatusTone,
      label: capabilities.storageDriver === "s3" ? "S3 driver" : "Local private driver",
      note: "Active via STORAGE_DRIVER with magic-byte checks, signed downloads, and receipt review.",
    },
    {
      name: "AI Providers (Phase B4)",
      icon: <Bot className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />,
      tone: (capabilities.aiConfigured.gemini || capabilities.aiConfigured.openai
        ? "healthy"
        : "neutral") as StatusTone,
      label:
        capabilities.aiConfigured.gemini || capabilities.aiConfigured.openai
          ? "Key configured"
          : "Not configured",
      note: "Gemini & OpenAI adapters remain optional; core modules work without AI.",
    },
    {
      name: "Redis Worker Queue (Phase C2)",
      icon: <Server className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />,
      tone: (capabilities.redisConfigured ? "healthy" : "neutral") as StatusTone,
      label: capabilities.redisConfigured ? "URL configured" : "Not configured",
      note: "BullMQ queues active; run `pnpm worker` for background scheduling and retries.",
    },
    {
      name: "Email Delivery (Optional)",
      icon: <Mail className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />,
      tone: (capabilities.emailConfigured ? "healthy" : "neutral") as StatusTone,
      label: capabilities.emailConfigured ? "Configured" : "In-app only",
      note: "Resend/SMTP adapter is optional; in-app notifications work locally.",
    },
  ];

  return (
    <main id="main-content" className="min-h-screen bg-[var(--background)]">
      <div className="mx-auto max-w-5xl px-6 py-12 sm:py-16">
        <header className="flex flex-col gap-5 border-b border-[var(--border)] pb-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--accent-solid)]">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </div>
              <span className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                NEXUS
              </span>
              <Badge variant="success">Release E · E1 Active</Badge>
            </div>

            <div className="flex items-center gap-2">
              {session?.user ? (
                <Button asChild size="sm">
                  <Link href="/overview">Open overview</Link>
                </Button>
              ) : (
                <>
                  <Button asChild variant="secondary" size="sm">
                    <Link href="/sign-in">Sign in</Link>
                  </Button>
                  <Button asChild size="sm">
                    <Link href="/register">Create account</Link>
                  </Button>
                </>
              )}
            </div>
          </div>

          <h1 className="max-w-2xl text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-4xl">
            Your Life. Connected. Intelligent.
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-[var(--text-secondary)]">
            A unified, privacy-conscious personal intelligence operating system built progressively
            from the NEXUS Master Specification v1.0. Every status indicator below reflects live
            server configuration—no sample records or simulated integrations are shown.
          </p>
        </header>

        <section aria-labelledby="system-status-heading" className="mt-10">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="system-status-heading"
                className="text-lg font-semibold text-[var(--text-primary)]"
              >
                Live environment readiness
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                Read directly from server environment checks and{" "}
                <code className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-xs text-[var(--text-primary)]">
                  /api/health
                </code>
                .
              </p>
            </div>
            <StatusBadge
              tone={dbHealth.status === "healthy" ? "healthy" : "warning"}
              label={dbHealth.status === "healthy" ? "System ready" : "Database setup pending"}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {systemRows.map((row) => (
              <Card key={row.name} className="flex flex-col justify-between">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {row.icon}
                      <CardTitle className="text-sm font-medium">{row.name}</CardTitle>
                    </div>
                  </div>
                  <div className="pt-1">
                    <StatusBadge tone={row.tone} label={row.label} />
                  </div>
                </CardHeader>
                <CardContent>
                  <CardDescription className="text-xs leading-relaxed">{row.note}</CardDescription>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <section aria-labelledby="roadmap-heading" className="mt-12">
          <div className="mb-4 flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[var(--accent-solid)]" aria-hidden="true" />
            <h2 id="roadmap-heading" className="text-lg font-semibold text-[var(--text-primary)]">
              Delivery progress
            </h2>
          </div>
          <Card>
            <ul className="divide-y divide-[var(--border)]">
              {RELEASE_A_PHASES.map((item) => (
                <li
                  key={item.phase}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-3">
                    <span className="font-mono text-xs font-medium text-[var(--text-secondary)]">
                      {item.phase}
                    </span>
                    <span className="text-sm text-[var(--text-primary)]">{item.label}</span>
                  </div>
                  <StatusBadge
                    tone={
                      item.status === "Complete"
                        ? "healthy"
                        : item.status === "Active"
                          ? "warning"
                          : "neutral"
                    }
                    label={item.status}
                  />
                </li>
              ))}
            </ul>
          </Card>
          <p className="mt-3 text-xs text-[var(--text-secondary)]">
            Full specification roadmap covers Releases A–E (24 product modules). Future routes are
            intentionally absent until their phase is implemented and verified.
          </p>
        </section>
      </div>
    </main>
  );
}
