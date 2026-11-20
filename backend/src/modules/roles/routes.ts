import { Router } from "express";

import { authenticate } from "../../core/middleware/auth.js";
import { requirePermission } from "../../core/middleware/permission.js";

import {
  createRoleController,
  getPermissionsController,
  getRoleController,
  getRolesController,
  replaceRolePermissionsController,
  updateRoleController,
} from "./controller.js";

const router = Router();

router.use(authenticate);

// GET /api/v1/roles/permissions
router.get(
  "/permissions",
  requirePermission("roles.read"),
  getPermissionsController,
);

// GET /api/v1/roles
router.get("/", requirePermission("roles.read"), getRolesController);

// GET /api/v1/roles/:id
router.get("/:id", requirePermission("roles.read"), getRoleController);

// POST /api/v1/roles
router.post("/", requirePermission("roles.manage"), createRoleController);

// PATCH /api/v1/roles/:id
router.patch("/:id", requirePermission("roles.manage"), updateRoleController);

// PATCH /api/v1/roles/:id/permissions
router.patch(
  "/:id/permissions",
  requirePermission("roles.manage"),
  replaceRolePermissionsController,
);

export default router;
