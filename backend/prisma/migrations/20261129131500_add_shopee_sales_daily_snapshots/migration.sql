CREATE TABLE "shopee_sales_daily_snapshots" (
    "id" UUID NOT NULL,
    "snapshotDate" DATE NOT NULL,
    "productCount" INTEGER NOT NULL,
    "totalQuantity" BIGINT NOT NULL,
    "totalQuantityKnownProducts" INTEGER NOT NULL,
    "soldQuantity" BIGINT NOT NULL,
    "soldQuantityKnownProducts" INTEGER NOT NULL,
    "estimatedRevenueMin" DECIMAL(24,2),
    "estimatedRevenueMax" DECIMAL(24,2),
    "estimatedRevenueProductCount" INTEGER NOT NULL,
    "achievedRevenueMin" DECIMAL(24,2),
    "achievedRevenueMax" DECIMAL(24,2),
    "achievedRevenueProductCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shopee_sales_daily_snapshots_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "shopee_sales_daily_snapshots_snapshotDate_key"
ON "shopee_sales_daily_snapshots"("snapshotDate");
