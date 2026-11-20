import { Router } from "express";

import { authenticate } from "../../core/middleware/auth.js";
import { requirePermission } from "../../core/middleware/permission.js";

import {
  completeInspectionController,
  getInspectionController,
  getPendingInspectionsController,
  getReceiptInspectionDetailController,
  saveInspectionResultsController,
  startReceiptInspectionController,
} from "./controller.js";

const router = Router();

router.use(authenticate);

// Danh sách phiếu nhập chờ kiểm định.
router.get(
  "/pending",
  requirePermission("inspections.read"),
  getPendingInspectionsController,
);

// Chi tiết kiểm định của phiếu nhập.
router.get(
  "/receipts/:receiptId",
  requirePermission("inspections.read"),
  getReceiptInspectionDetailController,
);

// Bắt đầu kiểm định phiếu nhập.
router.post(
  "/receipts/:receiptId/start",
  requirePermission("inspections.perform"),
  startReceiptInspectionController,
);

// Chi tiết một phiên kiểm định.
router.get(
  "/:id",
  requirePermission("inspections.read"),
  getInspectionController,
);

// Lưu kết quả từng tiêu chí.
router.put(
  "/:id/results",
  requirePermission("inspections.perform"),
  saveInspectionResultsController,
);

// Hoàn tất phiên kiểm định.
router.post(
  "/:id/complete",
  requirePermission("inspections.perform"),
  completeInspectionController,
);

export default router;
