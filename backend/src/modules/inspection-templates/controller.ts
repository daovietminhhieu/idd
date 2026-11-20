import type { RequestHandler } from "express";

import { AppError } from "../../core/errors/app-error.js";

import {
  createInspectionTemplate,
  getInspectionTemplateById,
  getInspectionTemplates,
  updateInspectionTemplate,
  updateInspectionTemplateStatus,
} from "./service.js";

import {
  createInspectionTemplateSchema,
  inspectionTemplateIdParamsSchema,
  inspectionTemplateListQuerySchema,
  updateInspectionTemplateSchema,
  updateInspectionTemplateStatusSchema,
} from "./validation.js";

export const getInspectionTemplatesController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const validation = inspectionTemplateListQuerySchema.safeParse(req.query);

    if (!validation.success) {
      throw new AppError(
        validation.error.issues[0]?.message ??
          "Invalid inspection template query parameters",
        400,
        "VALIDATION_ERROR",
      );
    }

    const result = await getInspectionTemplates(validation.data);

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

export const getInspectionTemplateController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const params = inspectionTemplateIdParamsSchema.safeParse(req.params);

    if (!params.success) {
      throw new AppError(
        "Invalid inspection template ID",
        400,
        "VALIDATION_ERROR",
      );
    }

    const template = await getInspectionTemplateById(params.data.id);

    res.status(200).json({
      success: true,
      data: template,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};

export const createInspectionTemplateController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const validation = createInspectionTemplateSchema.safeParse(req.body);

    if (!validation.success) {
      throw new AppError(
        validation.error.issues[0]?.message ??
          "Invalid inspection template data",
        400,
        "VALIDATION_ERROR",
      );
    }

    const template = await createInspectionTemplate(validation.data);

    res.status(201).json({
      success: true,
      data: template,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};

export const updateInspectionTemplateController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const params = inspectionTemplateIdParamsSchema.safeParse(req.params);

    if (!params.success) {
      throw new AppError(
        "Invalid inspection template ID",
        400,
        "VALIDATION_ERROR",
      );
    }

    const validation = updateInspectionTemplateSchema.safeParse(req.body);

    if (!validation.success) {
      throw new AppError(
        validation.error.issues[0]?.message ??
          "Invalid inspection template data",
        400,
        "VALIDATION_ERROR",
      );
    }

    const template = await updateInspectionTemplate(
      params.data.id,
      validation.data,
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

export const updateInspectionTemplateStatusController: RequestHandler =
  async (req, res, next) => {
    try {
      const params = inspectionTemplateIdParamsSchema.safeParse(req.params);

      if (!params.success) {
        throw new AppError(
          "Invalid inspection template ID",
          400,
          "VALIDATION_ERROR",
        );
      }

      const validation = updateInspectionTemplateStatusSchema.safeParse(
        req.body,
      );

      if (!validation.success) {
        throw new AppError(
          validation.error.issues[0]?.message ??
            "Invalid inspection template status",
          400,
          "VALIDATION_ERROR",
        );
      }

      const template = await updateInspectionTemplateStatus(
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
