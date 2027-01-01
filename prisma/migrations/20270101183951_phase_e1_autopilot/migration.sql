-- CreateEnum
CREATE TYPE "AutopilotMode" AS ENUM ('ASK', 'PLAN', 'PREPARE', 'EXECUTE', 'MONITOR');

-- CreateEnum
CREATE TYPE "AutopilotPermissionLevel" AS ENUM ('READ', 'PREPARE', 'CONFIRMED_EXECUTION', 'SCOPED_AUTOMATION');

-- CreateEnum
CREATE TYPE "AutopilotRunStatus" AS ENUM ('CREATED', 'PLANNING', 'PLAN_READY', 'AWAITING_APPROVAL', 'RUNNING', 'PAUSED', 'VERIFYING', 'SUCCEEDED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AutopilotStepStatus" AS ENUM ('PENDING', 'AWAITING_APPROVAL', 'RUNNING', 'SUCCEEDED', 'FAILED', 'SKIPPED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AutopilotRiskTier" AS ENUM ('LOW', 'MODERATE', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "AutopilotScopeType" AS ENUM ('DIRECTORY', 'DOMAIN');

-- CreateTable
CREATE TABLE "autopilot_scope_grants" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "scopeType" "AutopilotScopeType" NOT NULL,
    "scopeValue" TEXT NOT NULL,
    "permissionLevel" "AutopilotPermissionLevel" NOT NULL DEFAULT 'READ',
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "autopilot_scope_grants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "autopilot_runs" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "mode" "AutopilotMode" NOT NULL DEFAULT 'PREPARE',
    "requestText" TEXT NOT NULL,
    "planSummary" TEXT,
    "status" "AutopilotRunStatus" NOT NULL DEFAULT 'CREATED',
    "currentStepIndex" INTEGER NOT NULL DEFAULT 0,
    "verifiedResultJson" JSONB,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "autopilot_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "autopilot_steps" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "stepIndex" INTEGER NOT NULL,
    "toolName" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "inputJson" JSONB NOT NULL,
    "riskTier" "AutopilotRiskTier" NOT NULL,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "approvalHash" TEXT,
    "approvedAt" TIMESTAMP(3),
    "status" "AutopilotStepStatus" NOT NULL DEFAULT 'PENDING',
    "outputJson" JSONB,
    "verificationNote" TEXT,
    "injectionSignalsJson" JSONB NOT NULL DEFAULT '[]',
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "autopilot_steps_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "autopilot_scope_grants_workspaceId_ownerUserId_revokedAt_idx" ON "autopilot_scope_grants"("workspaceId", "ownerUserId", "revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "autopilot_scope_grants_workspaceId_ownerUserId_scopeType_sc_key" ON "autopilot_scope_grants"("workspaceId", "ownerUserId", "scopeType", "scopeValue");

-- CreateIndex
CREATE INDEX "autopilot_runs_workspaceId_ownerUserId_status_createdAt_idx" ON "autopilot_runs"("workspaceId", "ownerUserId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "autopilot_steps_runId_status_idx" ON "autopilot_steps"("runId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "autopilot_steps_runId_stepIndex_key" ON "autopilot_steps"("runId", "stepIndex");

-- AddForeignKey
ALTER TABLE "autopilot_scope_grants" ADD CONSTRAINT "autopilot_scope_grants_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "autopilot_scope_grants" ADD CONSTRAINT "autopilot_scope_grants_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "autopilot_runs" ADD CONSTRAINT "autopilot_runs_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "autopilot_runs" ADD CONSTRAINT "autopilot_runs_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "autopilot_steps" ADD CONSTRAINT "autopilot_steps_runId_fkey" FOREIGN KEY ("runId") REFERENCES "autopilot_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
