-- CreateEnum
CREATE TYPE "DraftStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'SENT', 'SEND_BLOCKED_SCOPE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "VoiceTranscriptStatus" AS ENUM ('RECORDED', 'AWAITING_APPROVAL', 'CONFIRMED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "VoiceRiskLevel" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateTable
CREATE TABLE "communication_drafts" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'manual',
    "connectionId" TEXT,
    "externalThreadId" TEXT,
    "externalMessageRef" TEXT,
    "toAddress" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "summary" TEXT,
    "labels" JSONB NOT NULL DEFAULT '[]',
    "status" "DraftStatus" NOT NULL DEFAULT 'DRAFT',
    "approvalHash" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvedByUserId" TEXT,
    "sentProviderMessageId" TEXT,
    "sentAt" TIMESTAMP(3),
    "sendError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "communication_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "communication_follow_ups" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "draftId" TEXT,
    "title" TEXT NOT NULL,
    "contactLabel" TEXT,
    "provider" TEXT NOT NULL DEFAULT 'manual',
    "externalMessageRef" TEXT,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "communication_follow_ups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "communication_contacts" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "label" TEXT,
    "provider" TEXT NOT NULL DEFAULT 'manual',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "communication_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voice_transcripts" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en-US',
    "transcript" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manual_input',
    "detectedIntent" TEXT,
    "targetPath" TEXT,
    "riskLevel" "VoiceRiskLevel" NOT NULL DEFAULT 'LOW',
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "approvalHash" TEXT,
    "status" "VoiceTranscriptStatus" NOT NULL DEFAULT 'RECORDED',
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voice_transcripts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "communication_drafts_workspaceId_ownerUserId_status_idx" ON "communication_drafts"("workspaceId", "ownerUserId", "status");

-- CreateIndex
CREATE INDEX "communication_follow_ups_workspaceId_ownerUserId_completed__idx" ON "communication_follow_ups"("workspaceId", "ownerUserId", "completed", "dueAt");

-- CreateIndex
CREATE INDEX "communication_contacts_workspaceId_ownerUserId_idx" ON "communication_contacts"("workspaceId", "ownerUserId");

-- CreateIndex
CREATE UNIQUE INDEX "communication_contacts_workspaceId_ownerUserId_email_key" ON "communication_contacts"("workspaceId", "ownerUserId", "email");

-- CreateIndex
CREATE INDEX "voice_transcripts_workspaceId_ownerUserId_createdAt_idx" ON "voice_transcripts"("workspaceId", "ownerUserId", "createdAt");

-- AddForeignKey
ALTER TABLE "communication_drafts" ADD CONSTRAINT "communication_drafts_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_drafts" ADD CONSTRAINT "communication_drafts_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_follow_ups" ADD CONSTRAINT "communication_follow_ups_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_follow_ups" ADD CONSTRAINT "communication_follow_ups_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_follow_ups" ADD CONSTRAINT "communication_follow_ups_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "communication_drafts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_contacts" ADD CONSTRAINT "communication_contacts_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_contacts" ADD CONSTRAINT "communication_contacts_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_transcripts" ADD CONSTRAINT "voice_transcripts_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_transcripts" ADD CONSTRAINT "voice_transcripts_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
