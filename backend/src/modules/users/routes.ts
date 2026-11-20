import { Router } from "express";

import { authenticate } from "../../core/middleware/auth.js";
import { requirePermission } from "../../core/middleware/permission.js";

import {
  createUserController,
  getUserController,
  getUsersController,
  updateUserController,
} from "./controller.js";

const router = Router();

router.use(authenticate);

// GET /api/v1/users
router.get("/", requirePermission("users.read"), getUsersController);

// GET /api/v1/users/:id
router.get("/:id", requirePermission("users.read"), getUserController);

// POST /api/v1/users
router.post("/", requirePermission("users.create"), createUserController);

// PATCH /api/v1/users/:id
router.patch("/:id", requirePermission("users.update"), updateUserController);

export default router;
