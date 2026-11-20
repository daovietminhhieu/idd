import type { RequestHandler } from "express";

import { AppError } from "../../core/errors/app-error.js";
import { login } from "./service.js";
import { loginSchema } from "./validation.js";

export const loginController: RequestHandler = async (req, res, next) => {
  try {
    const validation = loginSchema.safeParse(req.body);

    if (!validation.success) {
      throw new AppError("Invalid login data", 400, "VALIDATION_ERROR");
    }

    const result = await login(validation.data);

    res.status(200).json({
      success: true,
      data: result,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};

export const meController: RequestHandler = (req, res, next) => {
  try {
    if (!req.auth) {
      throw new AppError("Authentication required", 401, "UNAUTHENTICATED");
    }

    res.status(200).json({
      success: true,
      data: {
        user: req.auth,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};
