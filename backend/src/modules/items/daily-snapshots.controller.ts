import type { Request, Response } from "express";
import { z } from "zod";

import { AppError } from "../../core/errors/app-error.js";

import {
  getShopeeDailySnapshots,
  saveTodayShopeeDailySnapshot,
} from "./daily-snapshots.service.js";

const countSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const revenueValueSchema = z.number().finite().min(0).max(Number.MAX_SAFE_INTEGER);
const revenueRangeSchema = z
  .object({
    min: revenueValueSchema,
    max: revenueValueSchema,
  })
  .refine((range) => range.min <= range.max, {
    message: "Giá trị doanh thu tối thiểu không thể lớn hơn giá trị tối đa.",
  });

const dailySnapshotSchema = z.object({
  productCount: countSchema,
  totalQuantity: countSchema,
  totalQuantityKnownProducts: countSchema,
  soldQuantity: countSchema,
  soldQuantityKnownProducts: countSchema,
  estimatedRevenue: revenueRangeSchema.nullable(),
  estimatedRevenueProductCount: countSchema,
  achievedRevenue: revenueRangeSchema.nullable(),
  achievedRevenueProductCount: countSchema,
});

export async function getShopeeDailySnapshotsController(
  _req: Request,
  res: Response,
): Promise<void> {
  const snapshots = await getShopeeDailySnapshots();

  res.status(200).json({
    success: true,
    data: snapshots,
    timestamp: new Date().toISOString(),
  });
}

export async function saveTodayShopeeDailySnapshotController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = dailySnapshotSchema.safeParse(req.body);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Số liệu snapshot không hợp lệ.",
      400,
      "VALIDATION_ERROR",
    );
  }

  const snapshot = await saveTodayShopeeDailySnapshot(validation.data);

  res.status(200).json({
    success: true,
    data: snapshot,
    timestamp: new Date().toISOString(),
  });
}
