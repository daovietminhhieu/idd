import { Router } from "express";

import { authenticate } from "../../core/middleware/auth.js";
import { requirePermission } from "../../core/middleware/permission.js";

import {
  createCategoryController,
  getCategoriesController,
  getCategoryController,
  updateCategoryController,
  updateCategoryStatusController,
} from "./controller.js";

const router = Router();

// Tất cả API Categories đều yêu cầu đăng nhập.
router.use(authenticate);

// GET /api/v1/categories
router.get("/", requirePermission("categories.read"), getCategoriesController);

// GET /api/v1/categories/:id
router.get("/:id", requirePermission("categories.read"), getCategoryController);

// POST /api/v1/categories
router.post(
  "/",
  requirePermission("categories.manage"),
  createCategoryController,
);

// PATCH /api/v1/categories/:id
router.patch(
  "/:id",
  requirePermission("categories.manage"),
  updateCategoryController,
);

// PATCH /api/v1/categories/:id/status
router.patch(
  "/:id/status",
  requirePermission("categories.manage"),
  updateCategoryStatusController,
);

export default router;
