import { Router } from "express";

import { authenticate } from "../../core/middleware/auth.js";
import { requireRole } from "../../core/middleware/permission.js";

import {
  createUserReportController,
  getUserReportsController,
} from "./controller.js";

const router = Router();

router.use(authenticate);

router.post("/", createUserReportController);
router.get("/", requireRole("DEVELOPER"), getUserReportsController);

export default router;
