import { Router } from "express";

import { authenticate } from "../../core/middleware/auth.js";
import { requirePermission } from "../../core/middleware/permission.js";

import {
  createItemController,
  deleteItemController,
  getItemController,
  getItemsController,
  importShopeeItemsController,
  updateItemController,
  updateItemStatusController,
} from "./controller.js";
import {
  getShopeeDailySnapshotsController,
  saveTodayShopeeDailySnapshotController,
} from "./daily-snapshots.controller.js";

const router = Router();

// Tất cả API Items đều yêu cầu đăng nhập.
router.use(authenticate);

// Lấy danh sách vật phẩm.
router.get("/", requirePermission("items.read"), getItemsController);

router.get(
  "/daily-snapshots",
  requirePermission("items.read"),
  getShopeeDailySnapshotsController,
);
router.put(
  "/daily-snapshots/today",
  requirePermission("items.read"),
  saveTodayShopeeDailySnapshotController,
);

// Lấy chi tiết vật phẩm.
router.get("/:id", requirePermission("items.read"), getItemController);

// Tạo vật phẩm.
router.post("/", requirePermission("items.create"), createItemController);

// Nhập vật phẩm từ dữ liệu Shopee (crawl/trích xuất từ trang, không dùng Shopee API).
router.post(
  "/import/shopee",
  requirePermission("items.create"),
  importShopeeItemsController,
);

// Cập nhật thông tin vật phẩm.
router.patch("/:id", requirePermission("items.update"), updateItemController);

// Chỉ xóa vật phẩm chưa phát sinh dữ liệu kho; vật phẩm có lịch sử bị từ chối.
router.delete("/:id", requirePermission("items.update"), deleteItemController);

// Bật hoặc tắt vật phẩm.
router.patch(
  "/:id/status",
  requirePermission("items.update"),
  updateItemStatusController,
);

export default router;
