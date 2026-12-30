-- CreateEnum
CREATE TYPE "DeviceProfile" AS ENUM ('DESKTOP', 'TABLET', 'MOBILE');

-- CreateTable
CREATE TABLE "dashboard_layouts" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "deviceProfile" "DeviceProfile" NOT NULL DEFAULT 'DESKTOP',
    "widgets" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dashboard_layouts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "dashboard_layouts_workspaceId_idx" ON "dashboard_layouts"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "dashboard_layouts_userId_workspaceId_deviceProfile_key" ON "dashboard_layouts"("userId", "workspaceId", "deviceProfile");

-- AddForeignKey
ALTER TABLE "dashboard_layouts" ADD CONSTRAINT "dashboard_layouts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dashboard_layouts" ADD CONSTRAINT "dashboard_layouts_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
