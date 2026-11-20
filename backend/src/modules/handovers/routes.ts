import { Router } from "express";

import { authenticate } from "../../core/middleware/auth.js";
import { requirePermission } from "../../core/middleware/permission.js";

import {
  listHandovers,
  getHandoverDetail,
  getHandoverForIssue,
  createHandoverController,
} from "./controller.js";

const router = Router();

router.use(authenticate);

router.get("/", requirePermission("handovers.read"), listHandovers);

router.get(
  "/:handoverId",
  requirePermission("handovers.read"),
  getHandoverDetail,
);

router.get(
  "/issue/:issueId",
  requirePermission("handovers.read"),
  getHandoverForIssue,
);

router.post(
  "/issue/:issueId",
  requirePermission("handovers.create", "issues.execute"),
  createHandoverController,
);

export default router;
