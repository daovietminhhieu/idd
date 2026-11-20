import { Router } from "express";

import { authenticate } from "../../core/middleware/auth.js";
import { requirePermission } from "../../core/middleware/permission.js";

import {
  createInspectionTemplateController,
  getInspectionTemplateController,
  getInspectionTemplatesController,
  updateInspectionTemplateController,
  updateInspectionTemplateStatusController,
} from "./controller.js";

const router = Router();

router.use(authenticate);

router.get(
  "/",
  requirePermission("inspection_templates.read"),
  getInspectionTemplatesController,
);

router.get(
  "/:id",
  requirePermission("inspection_templates.read"),
  getInspectionTemplateController,
);

router.post(
  "/",
  requirePermission("inspection_templates.manage"),
  createInspectionTemplateController,
);

router.patch(
  "/:id",
  requirePermission("inspection_templates.manage"),
  updateInspectionTemplateController,
);

router.patch(
  "/:id/status",
  requirePermission("inspection_templates.manage"),
  updateInspectionTemplateStatusController,
);

export default router;
