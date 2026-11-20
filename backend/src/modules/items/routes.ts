import { Router } from "express";

import { authenticate } from "../../core/middleware/auth.js";
import { requirePermission } from "../../core/middleware/permission.js";

import {
  createItemController,
  getItemController,
  getItemsController,
  updateItemController,
  updateItemStatusController,
} from "./controller.js";

const router = Router();

// Tất cả API Items đều yêu cầu đăng nhập.
router.use(authenticate);

// Lấy danh sách vật phẩm.
router.get("/", requirePermission("items.read"), getItemsController);

// Lấy chi tiết vật phẩm.
router.get("/:id", requirePermission("items.read"), getItemController);

// Tạo vật phẩm.
router.post("/", requirePermission("items.create"), createItemController);

// Cập nhật thông tin vật phẩm.
router.patch("/:id", requirePermission("items.update"), updateItemController);

// Bật hoặc tắt vật phẩm.
router.patch(
  "/:id/status",
  requirePermission("items.update"),
  updateItemStatusController,
);

export default router;
