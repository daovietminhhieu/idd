import type { RequestHandler } from "express";

import { AppError } from "../../core/errors/app-error.js";

import {
  createItemTemplate,
  getItemTemplateById,
  getItemTemplates,
  updateItemTemplate,
  updateItemTemplateStatus,
} from "./service.js";

import {
  createItemTemplateSchema,
  itemTemplateIdParamsSchema,
  itemTemplateListQuerySchema,
  updateItemTemplateSchema,
  updateItemTemplateStatusSchema,
} from "./validation.js";

export const getItemTemplatesController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const validation = itemTemplateListQuerySchema.safeParse(req.query);

    if (!validation.success) {
      throw new AppError(
        validation.error.issues[0]?.message ??
          "Invalid item template query parameters",
        400,
        "VALIDATION_ERROR",
      );
    }

    const result = await getItemTemplates(validation.data);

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

export const getItemTemplateController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const params = itemTemplateIdParamsSchema.safeParse(req.params);

    if (!params.success) {
      throw new AppError("Invalid item template ID", 400, "VALIDATION_ERROR");
    }

    const template = await getItemTemplateById(params.data.id);

    res.status(200).json({
      success: true,
      data: template,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};

export const createItemTemplateController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const validation = createItemTemplateSchema.safeParse(req.body);

    if (!validation.success) {
      throw new AppError(
        validation.error.issues[0]?.message ?? "Invalid item template data",
        400,
        "VALIDATION_ERROR",
      );
    }

    const template = await createItemTemplate(validation.data);

    res.status(201).json({
      success: true,
      data: template,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};

export const updateItemTemplateController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const params = itemTemplateIdParamsSchema.safeParse(req.params);

    if (!params.success) {
      throw new AppError("Invalid item template ID", 400, "VALIDATION_ERROR");
    }

    const validation = updateItemTemplateSchema.safeParse(req.body);

    if (!validation.success) {
      throw new AppError(
        validation.error.issues[0]?.message ?? "Invalid item template data",
        400,
        "VALIDATION_ERROR",
      );
    }

    const template = await updateItemTemplate(params.data.id, validation.data);

    res.status(200).json({
      success: true,
      data: template,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};

export const updateItemTemplateStatusController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const params = itemTemplateIdParamsSchema.safeParse(req.params);

    if (!params.success) {
      throw new AppError("Invalid item template ID", 400, "VALIDATION_ERROR");
    }

    const validation = updateItemTemplateStatusSchema.safeParse(req.body);

    if (!validation.success) {
      throw new AppError(
        validation.error.issues[0]?.message ?? "Invalid item template status",
        400,
        "VALIDATION_ERROR",
      );
    }

    const template = await updateItemTemplateStatus(
      params.data.id,
      validation.data.isActive,
    );

    res.status(200).json({
      success: true,
      data: template,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};
