-- CreateEnum
CREATE TYPE "MilestoneKind" AS ENUM ('IOS', 'ANDROID', 'BOTH', 'CUSTOM');

-- CreateEnum
CREATE TYPE "MailStatus" AS ENUM ('UNSENT', 'SENDING', 'SENT', 'FAILED', 'UNCERTAIN');

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "clientEmail" TEXT;

-- CreateTable
CREATE TABLE "Milestone" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "kind" "MilestoneKind" NOT NULL,
    "title" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "notes" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mailStatus" "MailStatus" NOT NULL DEFAULT 'UNSENT',
    "recipient" TEXT,
    "attemptedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "Milestone_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Milestone_projectId_date_idx" ON "Milestone"("projectId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Milestone_projectId_title_version_date_key" ON "Milestone"("projectId", "title", "version", "date");

-- AddForeignKey
ALTER TABLE "Milestone" ADD CONSTRAINT "Milestone_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
