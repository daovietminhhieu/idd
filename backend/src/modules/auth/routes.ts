import { Router } from "express";

import { loginController, meController } from "./controller.js";

import { authenticate } from "../../core/middleware/auth.js";

const router = Router();

// POST /api/v1/auth/login
router.post("/login", loginController);

// GET /api/v1/auth/me
router.get("/me", authenticate, meController);

export default router;
