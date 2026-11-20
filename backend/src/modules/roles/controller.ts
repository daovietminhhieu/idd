import type { RequestHandler } from "express";

import { AppError } from "../../core/errors/app-error.js";

import {
  createRole,
  getPermissions,
  getRoleById,
  getRoles,
  replaceRolePermissions,
  updateRole,
} from "./service.js";

import {
  createRoleSchema,
  permissionListQuerySchema,
  replaceRolePermissionsSchema,
  roleIdParamsSchema,
  roleListQuerySchema,
  updateRoleSchema,
} from "./validation.js";

export const getRolesController: RequestHandler = async (req, res, next) => {
  try {
    const validation = roleListQuerySchema.safeParse(req.query);

    if (!validation.success) {
      throw new AppError(
        "Invalid role query parameters",
        400,
        "VALIDATION_ERROR",
      );
    }

    const result = await getRoles(validation.data);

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

export const getRoleController: RequestHandler = async (req, res, next) => {
  try {
    const params = roleIdParamsSchema.safeParse(req.params);

    if (!params.success) {
      throw new AppError("Invalid role ID", 400, "VALIDATION_ERROR");
    }

    const role = await getRoleById(params.data.id);

    res.status(200).json({
      success: true,
      data: role,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};

export const getPermissionsController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const validation = permissionListQuerySchema.safeParse(req.query);

    if (!validation.success) {
      throw new AppError(
        "Invalid permission query parameters",
        400,
        "VALIDATION_ERROR",
      );
    }

    const result = await getPermissions(validation.data.module);

    res.status(200).json({
      success: true,
      data: result,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};

export const createRoleController: RequestHandler = async (req, res, next) => {
  try {
    const validation = createRoleSchema.safeParse(req.body);

    if (!validation.success) {
      throw new AppError("Invalid role data", 400, "VALIDATION_ERROR");
    }

    const role = await createRole(validation.data);

    res.status(201).json({
      success: true,
      data: role,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};

export const updateRoleController: RequestHandler = async (req, res, next) => {
  try {
    const params = roleIdParamsSchema.safeParse(req.params);

    if (!params.success) {
      throw new AppError("Invalid role ID", 400, "VALIDATION_ERROR");
    }

    const validation = updateRoleSchema.safeParse(req.body);

    if (!validation.success) {
      throw new AppError("Invalid role data", 400, "VALIDATION_ERROR");
    }

    const role = await updateRole(params.data.id, validation.data);

    res.status(200).json({
      success: true,
      data: role,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};

export const replaceRolePermissionsController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const params = roleIdParamsSchema.safeParse(req.params);

    if (!params.success) {
      throw new AppError("Invalid role ID", 400, "VALIDATION_ERROR");
    }

    const validation = replaceRolePermissionsSchema.safeParse(req.body);

    if (!validation.success) {
      throw new AppError(
        "Invalid permission assignment data",
        400,
        "VALIDATION_ERROR",
      );
    }

    const role = await replaceRolePermissions(params.data.id, validation.data);

    res.status(200).json({
      success: true,
      data: role,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};
