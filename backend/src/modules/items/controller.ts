import type { Request, Response } from "express";

import { AppError } from "../../core/errors/app-error.js";

import {
  createItemSchema,
  importShopeeItemsSchema,
  itemIdParamsSchema,
  itemListQuerySchema,
  updateItemSchema,
  updateItemStatusSchema,
} from "./validation.js";

import {
  createItem,
  deleteItem,
  getItemById,
  getItems,
  importItemsFromShopee,
  updateItem,
  updateItemStatus,
} from "./service.js";

/**
 * Lấy danh sách vật phẩm.
 * GET /api/v1/items
 */
export async function getItemsController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = itemListQuerySchema.safeParse(req.query);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid query parameters",
      400,
      "VALIDATION_ERROR",
    );
  }

  const result = await getItems(validation.data);

  res.status(200).json({
    success: true,
    data: result.items,
    pagination: result.pagination,
    timestamp: new Date().toISOString(),
  });
}

/**
 * Lấy chi tiết vật phẩm.
 * GET /api/v1/items/:id
 */
export async function getItemController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = itemIdParamsSchema.safeParse(req.params);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid item ID",
      400,
      "VALIDATION_ERROR",
    );
  }

  const item = await getItemById(validation.data.id);

  res.status(200).json({
    success: true,
    data: item,
    timestamp: new Date().toISOString(),
  });
}

/**
 * Tạo vật phẩm.
 * POST /api/v1/items
 */
export async function createItemController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = createItemSchema.safeParse(req.body);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid item data",
      400,
      "VALIDATION_ERROR",
    );
  }

  const item = await createItem(validation.data);

  res.status(201).json({
    success: true,
    data: item,
    timestamp: new Date().toISOString(),
  });
}

/**
 * Cập nhật vật phẩm.
 * PATCH /api/v1/items/:id
 */
export async function updateItemController(
  req: Request,
  res: Response,
): Promise<void> {
  const paramsValidation = itemIdParamsSchema.safeParse(req.params);

  if (!paramsValidation.success) {
    throw new AppError(
      paramsValidation.error.issues[0]?.message ?? "Invalid item ID",
      400,
      "VALIDATION_ERROR",
    );
  }

  const bodyValidation = updateItemSchema.safeParse(req.body);

  if (!bodyValidation.success) {
    throw new AppError(
      bodyValidation.error.issues[0]?.message ?? "Invalid item data",
      400,
      "VALIDATION_ERROR",
    );
  }

  const item = await updateItem(paramsValidation.data.id, bodyValidation.data);

  res.status(200).json({
    success: true,
    data: item,
    timestamp: new Date().toISOString(),
  });
}

/**
 * Xóa vật phẩm chưa phát sinh dữ liệu kho.
 * DELETE /api/v1/items/:id
 */
export async function deleteItemController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = itemIdParamsSchema.safeParse(req.params);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid item ID",
      400,
      "VALIDATION_ERROR",
    );
  }

  const item = await deleteItem(validation.data.id);

  res.status(200).json({
    success: true,
    data: item,
    timestamp: new Date().toISOString(),
  });
}

/**
 * Bật hoặc tắt trạng thái vật phẩm.
 * PATCH /api/v1/items/:id/status
 */
export async function updateItemStatusController(
  req: Request,
  res: Response,
): Promise<void> {
  const paramsValidation = itemIdParamsSchema.safeParse(req.params);

  if (!paramsValidation.success) {
    throw new AppError(
      paramsValidation.error.issues[0]?.message ?? "Invalid item ID",
      400,
      "VALIDATION_ERROR",
    );
  }

  const bodyValidation = updateItemStatusSchema.safeParse(req.body);

  if (!bodyValidation.success) {
    throw new AppError(
      bodyValidation.error.issues[0]?.message ?? "Invalid status data",
      400,
      "VALIDATION_ERROR",
    );
  }

  const item = await updateItemStatus(
    paramsValidation.data.id,
    bodyValidation.data.isActive,
  );

  res.status(200).json({
    success: true,
    data: item,
    timestamp: new Date().toISOString(),
  });
}

/**
 * Nhập danh sách vật phẩm từ dữ liệu Shopee đã thu thập (crawl DOM, không dùng Shopee API).
 * POST /api/v1/items/import/shopee
 */
export async function importShopeeItemsController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = importShopeeItemsSchema.safeParse(req.body);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid Shopee import data",
      400,
      "VALIDATION_ERROR",
    );
  }

  const result = await importItemsFromShopee(validation.data);

  res.status(200).json({
    success: true,
    data: result,
    timestamp: new Date().toISOString(),
  });
}
