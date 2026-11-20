import type { Request, Response } from "express";

import { AppError } from "../../core/errors/app-error.js";

import {
  createReceiptSchema,
  receiptIdParamsSchema,
  receiptListQuerySchema,
  updateReceiptSchema,
} from "./validation.js";

import {
  cancelReceipt,
  createReceipt,
  getReceiptById,
  getReceipts,
  submitReceipt,
  updateReceipt,
} from "./service.js";

function getUserId(req: Request): string {
  if (!req.auth?.id) {
    throw new AppError("Authentication required", 401, "UNAUTHENTICATED");
  }

  return req.auth.id;
}

export async function getReceiptsController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = receiptListQuerySchema.safeParse(req.query);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid query parameters",
      400,
      "VALIDATION_ERROR",
    );
  }

  const result = await getReceipts(validation.data);

  res.status(200).json({
    success: true,
    data: result.items,
    pagination: result.pagination,
    timestamp: new Date().toISOString(),
  });
}

export async function getReceiptController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = receiptIdParamsSchema.safeParse(req.params);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid receipt ID",
      400,
      "VALIDATION_ERROR",
    );
  }

  const receipt = await getReceiptById(validation.data.id);

  res.status(200).json({
    success: true,
    data: receipt,
    timestamp: new Date().toISOString(),
  });
}

export async function createReceiptController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = createReceiptSchema.safeParse(req.body);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid receipt data",
      400,
      "VALIDATION_ERROR",
    );
  }

  const receipt = await createReceipt(validation.data, getUserId(req));

  res.status(201).json({
    success: true,
    data: receipt,
    timestamp: new Date().toISOString(),
  });
}

export async function updateReceiptController(
  req: Request,
  res: Response,
): Promise<void> {
  const paramsValidation = receiptIdParamsSchema.safeParse(req.params);

  if (!paramsValidation.success) {
    throw new AppError(
      paramsValidation.error.issues[0]?.message ?? "Invalid receipt ID",
      400,
      "VALIDATION_ERROR",
    );
  }

  const bodyValidation = updateReceiptSchema.safeParse(req.body);

  if (!bodyValidation.success) {
    throw new AppError(
      bodyValidation.error.issues[0]?.message ?? "Invalid receipt data",
      400,
      "VALIDATION_ERROR",
    );
  }

  const receipt = await updateReceipt(
    paramsValidation.data.id,
    bodyValidation.data,
    getUserId(req),
  );

  res.status(200).json({
    success: true,
    data: receipt,
    timestamp: new Date().toISOString(),
  });
}

export async function submitReceiptController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = receiptIdParamsSchema.safeParse(req.params);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid receipt ID",
      400,
      "VALIDATION_ERROR",
    );
  }

  const receipt = await submitReceipt(validation.data.id, getUserId(req));

  res.status(200).json({
    success: true,
    data: receipt,
    timestamp: new Date().toISOString(),
  });
}

export async function cancelReceiptController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = receiptIdParamsSchema.safeParse(req.params);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Invalid receipt ID",
      400,
      "VALIDATION_ERROR",
    );
  }

  const receipt = await cancelReceipt(validation.data.id, getUserId(req));

  res.status(200).json({
    success: true,
    data: receipt,
    timestamp: new Date().toISOString(),
  });
}
