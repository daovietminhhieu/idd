import { Router } from "express";

import { authenticate } from "../../core/middleware/auth.js";
import { requirePermission } from "../../core/middleware/permission.js";

import {
  approveReceiptController,
  getReceiptApprovalDetailController,
  listPendingReceiptApprovals,
  rejectReceiptController,
} from "./controller.js";

const router = Router();

router.use(authenticate);

// Danh sách phiếu nhập chờ quản lý duyệt.
router.get(
  "/",
  requirePermission("receipts.read"),
  listPendingReceiptApprovals,
);

// Chi tiết phiếu nhập chờ duyệt hoặc đã được xử lý.
router.get(
  "/:receiptId",
  requirePermission("receipts.read"),
  getReceiptApprovalDetailController,
);

// Duyệt toàn bộ hoặc duyệt một phần.
router.post(
  "/:receiptId/approve",
  requirePermission("receipts.approve"),
  approveReceiptController,
);

// Từ chối toàn bộ.
router.post(
  "/:receiptId/reject",
  requirePermission("receipts.reject"),
  rejectReceiptController,
);

export default router;
