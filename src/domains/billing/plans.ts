import type { BillingPlan } from "@prisma/client";

export interface PlanEntitlements {
  id: BillingPlan;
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

export const PLAN_CATALOG: Readonly<Record<BillingPlan, PlanEntitlements>> = {
  FREE: {
    id: "FREE",
    name: "Free",
    priceMonthlyUsd: 0,
    description: "Full core personal OS with local privacy controls.",
    limits: {
      maxSharedWorkspaces: 2,
      maxActiveWorkflows: 5,
      monthlyAiTokens: 100_000,
      storageQuotaBytes: 250 * 1024 * 1024, // 250 MB
    },
    features: [
      "Goals, tasks, habits, calendar, knowledge & finance",
      "Up to 2 shared workspaces",
      "Up to 5 active workflows",
      "100,000 monthly AI tokens (BYO/env key)",
    ],
  },
  PRO: {
    id: "PRO",
    name: "Pro",
    priceMonthlyUsd: 12,
    description: "Higher workspace, automation, storage, and AI quota ceilings.",
    limits: {
      maxSharedWorkspaces: 15,
      maxActiveWorkflows: 50,
      monthlyAiTokens: 2_000_000,
      storageQuotaBytes: 10 * 1024 * 1024 * 1024, // 10 GB
    },
    features: [
      "Everything in Free",
      "Up to 15 shared workspaces",
      "Up to 50 active workflows",
      "2,000,000 monthly AI tokens",
      "10 GB private document storage",
    ],
  },
};

export function getPlanEntitlements(plan: BillingPlan): PlanEntitlements {
  return PLAN_CATALOG[plan];
}
