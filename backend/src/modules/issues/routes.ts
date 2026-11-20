import { Router } from "express";

import { authenticate } from "../../core/middleware/auth.js";
import { requirePermission } from "../../core/middleware/permission.js";

import {
  listIssues,
  getIssueDetail,
  createIssueController,
  updateIssueController,
  submitIssueController,
  cancelIssueController,
} from "./controller.js";

const router = Router();

router.use(authenticate);

router.get("/", requirePermission("issues.read"), listIssues);

router.get("/:issueId", requirePermission("issues.read"), getIssueDetail);

router.post("/", requirePermission("issues.create"), createIssueController);

router.patch(
  "/:issueId",
  requirePermission("issues.update"),
  updateIssueController,
);

router.post(
  "/:issueId/submit",
  requirePermission("issues.submit"),
  submitIssueController,
);

router.post(
  "/:issueId/cancel",
  requirePermission("issues.update"),
  cancelIssueController,
);

export default router;
