import { Router } from "express";

import { authenticate } from "../../core/middleware/auth.js";
import { requirePermission } from "../../core/middleware/permission.js";

import {
  getInventoryBalanceByItemController,
  getInventoryBalancesController,
  getInventoryTransactionController,
  getInventoryTransactionsController,
  getSerialAssetController,
  getSerialAssetTransactionsController,
  getSerialAssetsController,
  getStockMovementReportController,
  getLowStockReportController,
  getSerialStatusReportController,
  getDashboardActivityController,
} from "./controller.js";

const router = Router();

router.use(authenticate);

// Tồn kho.
router.get(
  "/balances",
  requirePermission("inventory.read"),
  getInventoryBalancesController,
);

router.get(
  "/balances/:itemId",
  requirePermission("inventory.read"),
  getInventoryBalanceByItemController,
);

// Lịch sử giao dịch.
router.get(
  "/transactions",
  requirePermission("inventory.read"),
  getInventoryTransactionsController,
);

router.get(
  "/transactions/:id",
  requirePermission("inventory.read"),
  getInventoryTransactionController,
);
// Quản lý tài sản serial.
router.get(
  "/serial-assets",
  requirePermission("inventory.read"),
  getSerialAssetsController,
);

router.get(
  "/serial-assets/:id/transactions",
  requirePermission("inventory.read"),
  getSerialAssetTransactionsController,
);

router.get(
  "/serial-assets/:id",
  requirePermission("inventory.read"),
  getSerialAssetController,
);

// Báo cáo tồn kho.
router.get(
  "/reports/stock-movements",
  requirePermission("reports.read"),
  getStockMovementReportController,
);

router.get(
  "/reports/low-stock",
  requirePermission("reports.read"),
  getLowStockReportController,
);

router.get(
  "/reports/serial-status",
  requirePermission("reports.read"),
  getSerialStatusReportController,
);

router.get(
  "/reports/dashboard-activity",
  requirePermission("reports.read"),
  getDashboardActivityController,
);
export default router;
