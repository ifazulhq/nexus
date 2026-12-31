-- CreateEnum
CREATE TYPE "ArtifactCategory" AS ENUM ('DOCUMENT_REPORT', 'SPREADSHEET', 'PRESENTATION', 'PDF_DOCUMENT', 'EMAIL_MESSAGE', 'STUDY_MATERIAL', 'MEETING_MINUTES', 'TRAVEL_PLAN', 'PERSONAL_REPORT');

-- CreateEnum
CREATE TYPE "ArtifactStatus" AS ENUM ('DRAFT', 'REVIEWED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ExportFormat" AS ENUM ('MARKDOWN', 'HTML', 'CSV', 'JSON_SLIDES', 'PRINTABLE_PDF_HTML');

-- CreateEnum
CREATE TYPE "ExportJobStatus" AS ENUM ('READY', 'FAILED', 'DOWNLOADED');

-- CreateEnum
CREATE TYPE "InsightSeverity" AS ENUM ('URGENT', 'SUGGESTED');

-- CreateEnum
CREATE TYPE "InsightStatus" AS ENUM ('ACTIVE', 'SNOOZED', 'DISMISSED', 'ACTED');

-- CreateTable
CREATE TABLE "generated_artifacts" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" "ArtifactCategory" NOT NULL,
    "status" "ArtifactStatus" NOT NULL DEFAULT 'DRAFT',
    "currentVersion" INTEGER NOT NULL DEFAULT 1,
    "content" TEXT NOT NULL,
    "citations" JSONB NOT NULL DEFAULT '[]',
    "reviewNote" TEXT,
    "plannerMode" TEXT NOT NULL DEFAULT 'deterministic',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "generated_artifacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "artifact_versions" (
    "id" TEXT NOT NULL,
    "artifactId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "citations" JSONB NOT NULL DEFAULT '[]',
    "changeSummary" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "artifact_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "export_jobs" (
    "id" TEXT NOT NULL,
    "artifactId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "format" "ExportFormat" NOT NULL,
    "status" "ExportJobStatus" NOT NULL DEFAULT 'READY',
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageDriver" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "downloadConfirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "export_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proactive_insights" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "severity" "InsightSeverity" NOT NULL DEFAULT 'SUGGESTED',
    "status" "InsightStatus" NOT NULL DEFAULT 'ACTIVE',
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "suggestedActionLabel" TEXT,
    "suggestedActionHref" TEXT,
    "sourceRefs" JSONB NOT NULL DEFAULT '[]',
    "snoozedUntil" TIMESTAMP(3),
    "actedAt" TIMESTAMP(3),
    "dismissedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "proactive_insights_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "generated_artifacts_workspaceId_ownerUserId_updatedAt_idx" ON "generated_artifacts"("workspaceId", "ownerUserId", "updatedAt");

-- CreateIndex
CREATE INDEX "generated_artifacts_workspaceId_category_idx" ON "generated_artifacts"("workspaceId", "category");

-- CreateIndex
CREATE INDEX "artifact_versions_artifactId_createdAt_idx" ON "artifact_versions"("artifactId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "artifact_versions_artifactId_versionNumber_key" ON "artifact_versions"("artifactId", "versionNumber");

-- CreateIndex
CREATE INDEX "export_jobs_workspaceId_ownerUserId_createdAt_idx" ON "export_jobs"("workspaceId", "ownerUserId", "createdAt");

-- CreateIndex
CREATE INDEX "export_jobs_artifactId_idx" ON "export_jobs"("artifactId");

-- CreateIndex
CREATE UNIQUE INDEX "proactive_insights_dedupeKey_key" ON "proactive_insights"("dedupeKey");

-- CreateIndex
CREATE INDEX "proactive_insights_workspaceId_userId_status_severity_idx" ON "proactive_insights"("workspaceId", "userId", "status", "severity");

-- AddForeignKey
ALTER TABLE "generated_artifacts" ADD CONSTRAINT "generated_artifacts_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "generated_artifacts" ADD CONSTRAINT "generated_artifacts_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "artifact_versions" ADD CONSTRAINT "artifact_versions_artifactId_fkey" FOREIGN KEY ("artifactId") REFERENCES "generated_artifacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "artifact_versions" ADD CONSTRAINT "artifact_versions_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "export_jobs" ADD CONSTRAINT "export_jobs_artifactId_fkey" FOREIGN KEY ("artifactId") REFERENCES "generated_artifacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "export_jobs" ADD CONSTRAINT "export_jobs_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "export_jobs" ADD CONSTRAINT "export_jobs_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proactive_insights" ADD CONSTRAINT "proactive_insights_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proactive_insights" ADD CONSTRAINT "proactive_insights_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
