import type { NextFunction, Request, Response } from "express";

import { AppError } from "../../core/errors/app-error.js";

import { approveReceiptSchema, rejectReceiptSchema } from "./validation.js";

import {
  approveReceipt,
  getPendingReceiptApprovals,
  getReceiptApprovalDetail,
  rejectReceipt,
} from "./service.js";

function getUserId(req: Request): string {
  if (!req.auth?.id) {
    throw new AppError("Authentication required", 401, "UNAUTHENTICATED");
  }

  return req.auth.id;
}

export async function listPendingReceiptApprovals(
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const data = await getPendingReceiptApprovals();

    res.json({
      success: true,
      data,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
}

export async function getReceiptApprovalDetailController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const receiptId = req.params.receiptId;

    if (!receiptId) {
      throw new AppError("Receipt ID is required", 400, "RECEIPT_ID_REQUIRED");
    }
    if (typeof receiptId !== "string") {
      throw new AppError("ID phiếu nhập không hợp lệ.", 400);
    }

    const data = await getReceiptApprovalDetail(receiptId);

    res.json({
      success: true,
      data,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
}

export async function approveReceiptController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = approveReceiptSchema.safeParse(req.body);

    if (!parsed.success) {
      throw new AppError(
        parsed.error.issues[0]?.message ?? "Invalid request body",
        400,
        "VALIDATION_ERROR",
      );
    }
    const receiptId = req.params.receiptId;

    if (!receiptId) {
      throw new AppError("Receipt ID is required", 400, "RECEIPT_ID_REQUIRED");
    }

    if (typeof receiptId !== "string") {
      throw new AppError("ID phiếu nhập không hợp lệ.", 400);
    }

    const data = await approveReceipt(receiptId, getUserId(req), parsed.data);

    res.json({
      success: true,
      data,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
}

export async function rejectReceiptController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = rejectReceiptSchema.safeParse(req.body);

    if (!parsed.success) {
      throw new AppError(
        parsed.error.issues[0]?.message ?? "Invalid request body",
        400,
        "VALIDATION_ERROR",
      );
    }
    const receiptId = req.params.receiptId;

    if (!receiptId) {
      throw new AppError("Receipt ID is required", 400, "RECEIPT_ID_REQUIRED");
    }
    if (typeof receiptId !== "string") {
      throw new AppError("ID phiếu nhập không hợp lệ.", 400);
    }

    const data = await rejectReceipt(receiptId, getUserId(req), parsed.data);

    res.json({
      success: true,
      data,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
}
