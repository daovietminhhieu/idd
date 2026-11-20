import type { RequestHandler } from "express";

import { AppError } from "../../core/errors/app-error.js";

import { createUser, getUserById, getUsers, updateUser } from "./service.js";

import {
  createUserSchema,
  updateUserSchema,
  userIdParamsSchema,
  userListQuerySchema,
} from "./validation.js";

export const getUsersController: RequestHandler = async (req, res, next) => {
  try {
    const validation = userListQuerySchema.safeParse(req.query);

    if (!validation.success) {
      throw new AppError(
        validation.error.issues[0]?.message ?? "Invalid user query parameters",
        400,
        "VALIDATION_ERROR",
      );
    }

    const result = await getUsers(validation.data);

    res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};

export const getUserController: RequestHandler = async (req, res, next) => {
  try {
    const params = userIdParamsSchema.safeParse(req.params);

    if (!params.success) {
      throw new AppError("Invalid user ID", 400, "VALIDATION_ERROR");
    }

    const user = await getUserById(params.data.id);

    res.status(200).json({
      success: true,
      data: user,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};

export const createUserController: RequestHandler = async (req, res, next) => {
  try {
    const validation = createUserSchema.safeParse(req.body);

    if (!validation.success) {
      throw new AppError(
        validation.error.issues[0]?.message ?? "Invalid user data",
        400,
        "VALIDATION_ERROR",
      );
    }

    const user = await createUser(validation.data);

    res.status(201).json({
      success: true,
      data: user,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};

export const updateUserController: RequestHandler = async (req, res, next) => {
  try {
    const params = userIdParamsSchema.safeParse(req.params);

    if (!params.success) {
      throw new AppError("Invalid user ID", 400, "VALIDATION_ERROR");
    }

    const validation = updateUserSchema.safeParse(req.body);

    if (!validation.success) {
      throw new AppError(
        validation.error.issues[0]?.message ?? "Invalid user data",
        400,
        "VALIDATION_ERROR",
      );
    }

    const user = await updateUser(params.data.id, validation.data);

    res.status(200).json({
      success: true,
      data: user,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};
