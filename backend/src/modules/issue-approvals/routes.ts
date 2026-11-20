import { Router } from "express";

import { authenticate } from "../../core/middleware/auth.js";
import { requirePermission } from "../../core/middleware/permission.js";

import {
  listPendingIssueApprovals,
  getIssueApprovalDetailController,
  approveIssueController,
  rejectIssueController,
} from "./controller.js";

const router = Router();

router.use(authenticate);

router.get("/", requirePermission("issues.read"), listPendingIssueApprovals);

router.get(
  "/:issueId",
  requirePermission("issues.read"),
  getIssueApprovalDetailController,
);

router.post(
  "/:issueId/approve",
  requirePermission("issues.approve"),
  approveIssueController,
);

router.post(
  "/:issueId/reject",
  requirePermission("issues.reject"),
  rejectIssueController,
);

export default router;
