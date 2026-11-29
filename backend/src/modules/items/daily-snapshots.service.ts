import { prisma } from "../../config/database.js";

type RevenueRangeInput = {
  min: number;
  max: number;
} | null;

export type DailySnapshotInput = {
  productCount: number;
  totalQuantity: number;
  totalQuantityKnownProducts: number;
  soldQuantity: number;
  soldQuantityKnownProducts: number;
  estimatedRevenue: RevenueRangeInput;
  estimatedRevenueProductCount: number;
  achievedRevenue: RevenueRangeInput;
  achievedRevenueProductCount: number;
};

function getVietnamToday(): Date {
  const dateParts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const parts = Object.fromEntries(
    dateParts.map(({ type, value }) => [type, value]),
  );

  return new Date(
    Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
    ),
  );
}

function serializeSnapshot(snapshot: {
  snapshotDate: Date;
  productCount: number;
  totalQuantity: bigint;
  totalQuantityKnownProducts: number;
  soldQuantity: bigint;
  soldQuantityKnownProducts: number;
  estimatedRevenueMin: { toNumber(): number } | null;
  estimatedRevenueMax: { toNumber(): number } | null;
  estimatedRevenueProductCount: number;
  achievedRevenueMin: { toNumber(): number } | null;
  achievedRevenueMax: { toNumber(): number } | null;
  achievedRevenueProductCount: number;
}) {
  return {
    date: snapshot.snapshotDate.toISOString().slice(0, 10),
    productCount: snapshot.productCount,
    totalQuantity: Number(snapshot.totalQuantity),
    totalQuantityKnownProducts: snapshot.totalQuantityKnownProducts,
    soldQuantity: Number(snapshot.soldQuantity),
    soldQuantityKnownProducts: snapshot.soldQuantityKnownProducts,
    estimatedRevenue:
      snapshot.estimatedRevenueMin && snapshot.estimatedRevenueMax
        ? {
            min: snapshot.estimatedRevenueMin.toNumber(),
            max: snapshot.estimatedRevenueMax.toNumber(),
          }
        : null,
    estimatedRevenueProductCount: snapshot.estimatedRevenueProductCount,
    achievedRevenue:
      snapshot.achievedRevenueMin && snapshot.achievedRevenueMax
        ? {
            min: snapshot.achievedRevenueMin.toNumber(),
            max: snapshot.achievedRevenueMax.toNumber(),
          }
        : null,
    achievedRevenueProductCount: snapshot.achievedRevenueProductCount,
  };
}

function toDatabaseData(input: DailySnapshotInput) {
  return {
    productCount: input.productCount,
    totalQuantity: BigInt(input.totalQuantity),
    totalQuantityKnownProducts: input.totalQuantityKnownProducts,
    soldQuantity: BigInt(input.soldQuantity),
    soldQuantityKnownProducts: input.soldQuantityKnownProducts,
    estimatedRevenueMin: input.estimatedRevenue?.min ?? null,
    estimatedRevenueMax: input.estimatedRevenue?.max ?? null,
    estimatedRevenueProductCount: input.estimatedRevenueProductCount,
    achievedRevenueMin: input.achievedRevenue?.min ?? null,
    achievedRevenueMax: input.achievedRevenue?.max ?? null,
    achievedRevenueProductCount: input.achievedRevenueProductCount,
  };
}

export async function getShopeeDailySnapshots() {
  const today = getVietnamToday();
  const firstDay = new Date(today.getTime() - 89 * 24 * 60 * 60 * 1000);
  const snapshots = await prisma.shopeeSalesDailySnapshot.findMany({
    where: {
      snapshotDate: {
        gte: firstDay,
        lte: today,
      },
    },
    orderBy: { snapshotDate: "asc" },
  });

  return snapshots.map(serializeSnapshot);
}

export async function saveTodayShopeeDailySnapshot(
  input: DailySnapshotInput,
) {
  const today = getVietnamToday();
  const snapshot = await prisma.shopeeSalesDailySnapshot.upsert({
    where: { snapshotDate: today },
    create: {
      snapshotDate: today,
      ...toDatabaseData(input),
    },
    update: toDatabaseData(input),
  });

  return serializeSnapshot(snapshot);
}
