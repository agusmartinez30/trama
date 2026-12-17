-- AlterTable
ALTER TABLE "ServiceAccount" ADD COLUMN     "sharedWithClient" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "submittedByClient" BOOLEAN NOT NULL DEFAULT false;
