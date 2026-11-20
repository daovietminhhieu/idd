import type { RequestHandler } from "express";

import { AppError } from "../../core/errors/app-error.js";

import {
  createCategory,
  getCategories,
  getCategoryById,
  updateCategory,
  updateCategoryStatus,
} from "./service.js";

import {
  categoryIdParamsSchema,
  categoryListQuerySchema,
  createCategorySchema,
  updateCategorySchema,
  updateCategoryStatusSchema,
} from "./validation.js";

function getValidationMessage(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
  fallback: string,
): string {
  const issue = issues[0];
  if (!issue) return fallback;

  const path = issue.path.map(String).join(".");
  return path ? `${path}: ${issue.message}` : issue.message;
}

export const getCategoriesController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const validation = categoryListQuerySchema.safeParse(req.query);

    if (!validation.success) {
      throw new AppError(
        "Invalid category query parameters",
        400,
        "VALIDATION_ERROR",
      );
    }

    const result = await getCategories(validation.data);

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

export const getCategoryController: RequestHandler = async (req, res, next) => {
  try {
    const params = categoryIdParamsSchema.safeParse(req.params);

    if (!params.success) {
      throw new AppError("Invalid category ID", 400, "VALIDATION_ERROR");
    }

    const category = await getCategoryById(params.data.id);

    res.status(200).json({
      success: true,
      data: category,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};

export const createCategoryController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const validation = createCategorySchema.safeParse(req.body);

    if (!validation.success) {
      throw new AppError(
        getValidationMessage(validation.error.issues, "Invalid category data"),
        400,
        "VALIDATION_ERROR",
      );
    }

    const category = await createCategory(validation.data);

    res.status(201).json({
      success: true,
      data: category,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};

export const updateCategoryController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const params = categoryIdParamsSchema.safeParse(req.params);

    if (!params.success) {
      throw new AppError("Invalid category ID", 400, "VALIDATION_ERROR");
    }

    const validation = updateCategorySchema.safeParse(req.body);

    if (!validation.success) {
      throw new AppError(
        getValidationMessage(validation.error.issues, "Invalid category data"),
        400,
        "VALIDATION_ERROR",
      );
    }

    const category = await updateCategory(params.data.id, validation.data);

    res.status(200).json({
      success: true,
      data: category,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};

export const updateCategoryStatusController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const params = categoryIdParamsSchema.safeParse(req.params);

    if (!params.success) {
      throw new AppError("Invalid category ID", 400, "VALIDATION_ERROR");
    }

    const validation = updateCategoryStatusSchema.safeParse(req.body);

    if (!validation.success) {
      throw new AppError(
        getValidationMessage(
          validation.error.issues,
          "Invalid category status",
        ),
        400,
        "VALIDATION_ERROR",
      );
    }

    const category = await updateCategoryStatus(
      params.data.id,
      validation.data.isActive,
    );

    res.status(200).json({
      success: true,
      data: category,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};
