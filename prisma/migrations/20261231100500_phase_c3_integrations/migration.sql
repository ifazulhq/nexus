-- CreateEnum
CREATE TYPE "IntegrationStatus" AS ENUM ('NOT_CONNECTED', 'AUTHORIZATION_STARTED', 'CONNECTED', 'SYNCING', 'HEALTHY', 'NEEDS_REAUTH', 'ERROR', 'DISCONNECTED');

-- CreateTable
CREATE TABLE "integration_connections" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "accountEmail" TEXT,
    "status" "IntegrationStatus" NOT NULL DEFAULT 'NOT_CONNECTED',
    "encryptedCredentials" TEXT,
    "oauthStateHash" TEXT,
    "oauthCodeVerifierEnc" TEXT,
    "oauthStateExpiresAt" TIMESTAMP(3),
    "scopes" JSONB NOT NULL DEFAULT '[]',
    "expiresAt" TIMESTAMP(3),
    "lastSyncedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "syncCursor" TEXT,
    "syncedItemCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "integration_connections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "integration_connections_workspaceId_userId_status_idx" ON "integration_connections"("workspaceId", "userId", "status");

-- CreateIndex
CREATE INDEX "integration_connections_provider_userId_idx" ON "integration_connections"("provider", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "integration_connections_userId_workspaceId_provider_key" ON "integration_connections"("userId", "workspaceId", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "calendar_events_workspaceId_externalProviderId_key" ON "calendar_events"("workspaceId", "externalProviderId");

-- AddForeignKey
ALTER TABLE "integration_connections" ADD CONSTRAINT "integration_connections_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_connections" ADD CONSTRAINT "integration_connections_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
