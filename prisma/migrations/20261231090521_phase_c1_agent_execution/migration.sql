-- CreateEnum
CREATE TYPE "AgentRunStatus" AS ENUM ('PLANNING', 'AWAITING_APPROVAL', 'RUNNING', 'PAUSED', 'SUCCEEDED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AgentRiskLevel" AS ENUM ('LOW', 'MODERATE', 'HIGH', 'CRITICAL_EXTERNAL');

-- CreateEnum
CREATE TYPE "AgentStepStatus" AS ENUM ('PENDING', 'AWAITING_APPROVAL', 'RUNNING', 'SUCCEEDED', 'FAILED', 'SKIPPED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ApprovalDecision" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED');

-- CreateTable
CREATE TABLE "agent_runs" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "conversationId" TEXT,
    "requestText" TEXT NOT NULL,
    "status" "AgentRunStatus" NOT NULL DEFAULT 'PLANNING',
    "riskLevel" "AgentRiskLevel" NOT NULL DEFAULT 'LOW',
    "plan" JSONB NOT NULL,
    "maxSteps" INTEGER NOT NULL DEFAULT 6,
    "maxDurationMs" INTEGER NOT NULL DEFAULT 60000,
    "stepsExecuted" INTEGER NOT NULL DEFAULT 0,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_steps" (
    "id" TEXT NOT NULL,
    "agentRunId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "toolName" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "riskLevel" "AgentRiskLevel" NOT NULL DEFAULT 'LOW',
    "status" "AgentStepStatus" NOT NULL DEFAULT 'PENDING',
    "approvalRequired" BOOLEAN NOT NULL DEFAULT false,
    "idempotencyKey" TEXT NOT NULL,
    "actionHash" TEXT NOT NULL,
    "inputPayload" JSONB NOT NULL,
    "inputSummary" JSONB NOT NULL,
    "outputSummary" JSONB,
    "verificationStatus" TEXT,
    "verificationNote" TEXT,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approvals" (
    "id" TEXT NOT NULL,
    "agentRunId" TEXT NOT NULL,
    "stepId" TEXT NOT NULL,
    "requestedByUserId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "decision" "ApprovalDecision" NOT NULL DEFAULT 'PENDING',
    "actionHash" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "affectedData" TEXT NOT NULL,
    "estimatedCost" TEXT,
    "riskLevel" "AgentRiskLevel" NOT NULL,
    "riskExplanation" TEXT NOT NULL,
    "decidedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "approvals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agent_runs_workspaceId_userId_createdAt_idx" ON "agent_runs"("workspaceId", "userId", "createdAt");

-- CreateIndex
CREATE INDEX "agent_runs_status_updatedAt_idx" ON "agent_runs"("status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "agent_steps_idempotencyKey_key" ON "agent_steps"("idempotencyKey");

-- CreateIndex
CREATE INDEX "agent_steps_agentRunId_status_idx" ON "agent_steps"("agentRunId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "agent_steps_agentRunId_sequence_key" ON "agent_steps"("agentRunId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "approvals_stepId_key" ON "approvals"("stepId");

-- CreateIndex
CREATE INDEX "approvals_workspaceId_requestedByUserId_decision_idx" ON "approvals"("workspaceId", "requestedByUserId", "decision");

-- CreateIndex
CREATE INDEX "approvals_expiresAt_idx" ON "approvals"("expiresAt");

-- AddForeignKey
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "ai_conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_steps" ADD CONSTRAINT "agent_steps_agentRunId_fkey" FOREIGN KEY ("agentRunId") REFERENCES "agent_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_agentRunId_fkey" FOREIGN KEY ("agentRunId") REFERENCES "agent_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "agent_steps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_requestedByUserId_fkey" FOREIGN KEY ("requestedByUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
