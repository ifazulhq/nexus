"use client";

import * as React from "react";
import { Check, CreditCard } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/shared/status-badge";

interface PlanItem {
  id: "FREE" | "PRO";
  name: string;
  priceMonthlyUsd: number;
  description: string;
  limits: {
    maxSharedWorkspaces: number;
    maxActiveWorkflows: number;
    monthlyAiTokens: number;
    storageQuotaBytes: number;
  };
  features: string[];
}

interface BillingSnapshotDto {
  subscription: {
    id: string;
    plan: "FREE" | "PRO";
    status: string;
    currentPeriodEnd: string | null;
    gracePeriodEndsAt: string | null;
    cancelAtPeriodEnd: boolean;
  };
  entitlements: PlanItem;
  catalog: PlanItem[];
  usage: {
    sharedWorkspaces: number;
    activeWorkflows: number;
    monthlyAiTokens: number;
    storageBytes: number;
  };
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    amountCents: number;
    currency: string;
    status: string;
    hostedUrl: string | null;
    periodStart: string;
    periodEnd: string;
  }>;
  stripe: {
    checkoutConfigured: boolean;
    webhookConfigured: boolean;
  };
  policyNote: string;
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function BillingClient({ initialData }: { initialData: BillingSnapshotDto }) {
  const [data, setData] = React.useState<BillingSnapshotDto>(initialData);
  const [banner, setBanner] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = React.useState(false);

  async function handlePlanAction(targetPlan: "FREE" | "PRO") {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: targetPlan }),
      });
      const json = (await res.json()) as {
        data?: { checkoutUrl: string | null; message: string; configured: boolean };
        error?: { message?: string };
      };
      if (!res.ok) {
        setBanner({ tone: "err", text: json.error?.message ?? "Request failed." });
        return;
      }
      if (json.data?.checkoutUrl) {
        window.location.href = json.data.checkoutUrl;
        return;
      }
      const refreshRes = await fetch("/api/billing");
      if (refreshRes.ok) {
        setData(((await refreshRes.json()) as { data: BillingSnapshotDto }).data);
      }
      setBanner({
        tone: json.data?.configured ? "ok" : "err",
        text: json.data?.message ?? "Updated.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Billing
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Plan entitlements, live usage limits, and invoice references.
          </p>
        </div>
        <StatusBadge
          tone={data.stripe.checkoutConfigured ? "healthy" : "neutral"}
          label={data.stripe.checkoutConfigured ? "Stripe configured" : "Stripe not configured"}
        />
      </div>

      <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        <strong className="text-[var(--text-primary)]">Payment security:</strong> {data.policyNote}
      </div>

      {banner ? (
        <div
          role={banner.tone === "err" ? "alert" : "status"}
          className={
            banner.tone === "err"
              ? "rounded-[var(--radius-md)] border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
              : "rounded-[var(--radius-md)] border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
          }
        >
          {banner.text}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Current plan</CardDescription>
            <CardTitle className="flex items-center gap-2 text-2xl">
              {data.subscription.plan}
              <Badge variant="neutral">{data.subscription.status}</Badge>
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Shared workspaces</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {data.usage.sharedWorkspaces}/{data.entitlements.limits.maxSharedWorkspaces}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Active workflows</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {data.usage.activeWorkflows}/{data.entitlements.limits.maxActiveWorkflows}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-xs">Storage used</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatMb(data.usage.storageBytes)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {data.catalog.map((plan) => {
          const isCurrent = data.subscription.plan === plan.id;
          return (
            <Card key={plan.id}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg">{plan.name}</CardTitle>
                  <span className="font-mono text-lg font-semibold">
                    ${plan.priceMonthlyUsd}/mo
                  </span>
                </div>
                <CardDescription>{plan.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <ul className="space-y-1.5 text-sm text-[var(--text-secondary)]">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                {isCurrent ? (
                  <Badge variant="success">Current plan</Badge>
                ) : (
                  <Button
                    type="button"
                    disabled={busy}
                    variant={plan.id === "PRO" ? "primary" : "secondary"}
                    onClick={() => handlePlanAction(plan.id)}
                  >
                    <CreditCard className="h-4 w-4" aria-hidden="true" />
                    {plan.id === "PRO" ? "Upgrade to Pro" : "Switch to Free"}
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Invoice references</CardTitle>
          <CardDescription>
            Hosted invoice links only — no card data stored locally.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.invoices.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No invoices yet.</p>
          ) : (
            <ul className="space-y-2">
              {data.invoices.map((inv) => (
                <li
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-sm"
                >
                  <span className="font-mono">{inv.invoiceNumber}</span>
                  <span>
                    {inv.currency} {(inv.amountCents / 100).toFixed(2)} · {inv.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
