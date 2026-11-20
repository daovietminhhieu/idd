import { Router } from "express";

import { authenticate } from "../../core/middleware/auth.js";
import { requirePermission } from "../../core/middleware/permission.js";

import {
  createItemTemplateController,
  getItemTemplateController,
  getItemTemplatesController,
  updateItemTemplateController,
  updateItemTemplateStatusController,
} from "./controller.js";

const router = Router();

router.use(authenticate);

// GET /api/v1/item-templates
router.get("/", requirePermission("items.read"), getItemTemplatesController);

// GET /api/v1/item-templates/:id
router.get("/:id", requirePermission("items.read"), getItemTemplateController);

// POST /api/v1/item-templates
router.post(
  "/",
  requirePermission("items.create"),
  createItemTemplateController,
);

// PATCH /api/v1/item-templates/:id
router.patch(
  "/:id",
  requirePermission("items.update"),
  updateItemTemplateController,
);

// PATCH /api/v1/item-templates/:id/status
router.patch(
  "/:id/status",
  requirePermission("items.update"),
  updateItemTemplateStatusController,
);

export default router;
