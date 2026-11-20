import { Router } from "express";

import { authenticate } from "../../core/middleware/auth.js";

import {
  getNotificationsController,
  markAllNotificationsReadController,
  markNotificationReadController,
} from "./controller.js";

const router = Router();

router.use(authenticate);

router.get("/", getNotificationsController);
router.post("/read-all", markAllNotificationsReadController);
router.post("/:notificationId/read", markNotificationReadController);

export default router;
