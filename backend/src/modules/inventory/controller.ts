import type { Request, Response } from "express";

import { AppError } from "../../core/errors/app-error.js";

import {
  inventoryBalanceListQuerySchema,
  inventoryItemParamsSchema,
  inventoryTransactionListQuerySchema,
  inventoryTransactionParamsSchema,
  serialAssetListQuerySchema,
  serialAssetParamsSchema,
  stockMovementReportQuerySchema,
  lowStockReportQuerySchema,
  serialStatusReportQuerySchema,
  dashboardActivityQuerySchema,
} from "./validation.js";

import {
  getInventoryBalanceByItem,
  getInventoryBalances,
  getInventoryTransactionById,
  getInventoryTransactions,
  getSerialAssets,
  getSerialAssetById,
  getSerialAssetTransactions,
  getStockMovementReport,
  getLowStockReport,
  getSerialStatusReport,
  getDashboardActivity,
} from "./service.js";

/**
 * GET /api/v1/inventory/balances
 */
export async function getInventoryBalancesController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = inventoryBalanceListQuerySchema.safeParse(req.query);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid query parameters",
      400,
      "VALIDATION_ERROR",
    );
  }

  const result = await getInventoryBalances(validation.data);

  res.status(200).json({
    success: true,
    data: result.items,
    pagination: result.pagination,
    timestamp: new Date().toISOString(),
  });
}

/**
 * GET /api/v1/inventory/balances/:itemId
 */
export async function getInventoryBalanceByItemController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = inventoryItemParamsSchema.safeParse(req.params);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid item ID",
      400,
      "VALIDATION_ERROR",
    );
  }

  const result = await getInventoryBalanceByItem(validation.data.itemId);

  res.status(200).json({
    success: true,
    data: result,
    timestamp: new Date().toISOString(),
  });
}

/**
 * GET /api/v1/inventory/transactions
 */
export async function getInventoryTransactionsController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = inventoryTransactionListQuerySchema.safeParse(req.query);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid query parameters",
      400,
      "VALIDATION_ERROR",
    );
  }

  const result = await getInventoryTransactions(validation.data);

  res.status(200).json({
    success: true,
    data: result.items,
    pagination: result.pagination,
    timestamp: new Date().toISOString(),
  });
}

/**
 * GET /api/v1/inventory/transactions/:id
 */
export async function getInventoryTransactionController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = inventoryTransactionParamsSchema.safeParse(req.params);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid transaction ID",
      400,
      "VALIDATION_ERROR",
    );
  }

  const transaction = await getInventoryTransactionById(validation.data.id);

  res.status(200).json({
    success: true,
    data: transaction,
    timestamp: new Date().toISOString(),
  });
}

/**
 * GET /api/v1/inventory/serial-assets
 */
export async function getSerialAssetsController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = serialAssetListQuerySchema.safeParse(req.query);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid query parameters",
      400,
      "VALIDATION_ERROR",
    );
  }

  const result = await getSerialAssets(validation.data);

  res.status(200).json({
    success: true,
    data: result.items,
    pagination: result.pagination,
    timestamp: new Date().toISOString(),
  });
}

/**
 * GET /api/v1/inventory/serial-assets/:id
 */
export async function getSerialAssetController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = serialAssetParamsSchema.safeParse(req.params);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid serial asset ID",
      400,
      "VALIDATION_ERROR",
    );
  }

  const asset = await getSerialAssetById(validation.data.id);

  res.status(200).json({
    success: true,
    data: asset,
    timestamp: new Date().toISOString(),
  });
}

/**
 * GET /api/v1/inventory/serial-assets/:id/transactions
 */
export async function getSerialAssetTransactionsController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = serialAssetParamsSchema.safeParse(req.params);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid serial asset ID",
      400,
      "VALIDATION_ERROR",
    );
  }

  const result = await getSerialAssetTransactions(validation.data.id);

  res.status(200).json({
    success: true,
    data: result,
    timestamp: new Date().toISOString(),
  });
}

/**
 * GET /api/v1/inventory/reports/stock-movements
 */
export async function getStockMovementReportController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = stockMovementReportQuerySchema.safeParse(req.query);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid query parameters",
      400,
      "VALIDATION_ERROR",
    );
  }

  const result = await getStockMovementReport(validation.data);

  res.status(200).json({
    success: true,
    data: result,
    timestamp: new Date().toISOString(),
  });
}

/**
 * GET /api/v1/inventory/reports/low-stock
 */
export async function getLowStockReportController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = lowStockReportQuerySchema.safeParse(req.query);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid query parameters",
      400,
      "VALIDATION_ERROR",
    );
  }

  const result = await getLowStockReport(validation.data);

  res.status(200).json({
    success: true,
    data: result.items,
    pagination: result.pagination,
    summary: result.summary,
    timestamp: new Date().toISOString(),
  });
}

/**
 * GET /api/v1/inventory/reports/serial-status
 */
export async function getSerialStatusReportController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = serialStatusReportQuerySchema.safeParse(req.query);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid query parameters",
      400,
      "VALIDATION_ERROR",
    );
  }

  const result = await getSerialStatusReport(validation.data);

  res.status(200).json({
    success: true,
    data: result,
    timestamp: new Date().toISOString(),
  });
}

export async function getDashboardActivityController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = dashboardActivityQuerySchema.safeParse(req.query);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid query parameters",
      400,
      "VALIDATION_ERROR",
    );
  }

  const result = await getDashboardActivity(validation.data);

  res.status(200).json({
    success: true,
    data: result,
    timestamp: new Date().toISOString(),
  });
}
