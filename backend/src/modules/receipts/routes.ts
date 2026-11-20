import { Router } from "express";

import { authenticate } from "../../core/middleware/auth.js";
import { requirePermission } from "../../core/middleware/permission.js";

import {
  cancelReceiptController,
  createReceiptController,
  getReceiptController,
  getReceiptsController,
  submitReceiptController,
  updateReceiptController,
} from "./controller.js";

const router = Router();

router.use(authenticate);

// Danh sách phiếu nhập.
router.get("/", requirePermission("receipts.read"), getReceiptsController);

// Chi tiết phiếu nhập.
router.get("/:id", requirePermission("receipts.read"), getReceiptController);

// Tạo phiếu nhập.
router.post("/", requirePermission("receipts.create"), createReceiptController);

// Cập nhật phiếu nhập DRAFT.
router.patch(
  "/:id",
  requirePermission("receipts.update"),
  updateReceiptController,
);

// Gửi phiếu nhập để kiểm tra.
router.post(
  "/:id/submit",
  requirePermission("receipts.submit"),
  submitReceiptController,
);

// Hủy phiếu nhập chưa bắt đầu kiểm tra.
router.post(
  "/:id/cancel",
  requirePermission("receipts.update"),
  cancelReceiptController,
);

export default router;
