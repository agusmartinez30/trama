-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "feedbackId" TEXT;

-- AlterTable
ALTER TABLE "Movement" ADD COLUMN     "decidedAt" TIMESTAMP(3),
ADD COLUMN     "decidedBy" TEXT,
ADD COLUMN     "decisionNote" TEXT,
ADD COLUMN     "revision" INTEGER NOT NULL DEFAULT 1,
ALTER COLUMN "approved" SET DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "Task_feedbackId_key" ON "Task"("feedbackId");

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_feedbackId_fkey" FOREIGN KEY ("feedbackId") REFERENCES "Feedback"("id") ON DELETE SET NULL ON UPDATE CASCADE;
