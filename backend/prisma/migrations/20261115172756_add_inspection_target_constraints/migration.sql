/*
  Warnings:

  - A unique constraint covering the columns `[receiptLineId]` on the table `inspections` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[serialAssetId]` on the table `inspections` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "inspections_receiptLineId_idx";

-- DropIndex
DROP INDEX "inspections_serialAssetId_idx";

-- CreateIndex
CREATE UNIQUE INDEX "inspections_receiptLineId_key" ON "inspections"("receiptLineId");

-- CreateIndex
CREATE UNIQUE INDEX "inspections_serialAssetId_key" ON "inspections"("serialAssetId");

-- Ensure each inspection belongs to exactly one target
ALTER TABLE "inspections"
ADD CONSTRAINT "inspections_exactly_one_target_check"
CHECK (
  ("receiptLineId" IS NOT NULL AND "serialAssetId" IS NULL)
  OR
  ("receiptLineId" IS NULL AND "serialAssetId" IS NOT NULL)
);
