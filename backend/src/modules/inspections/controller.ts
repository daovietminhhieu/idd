import type { Request, Response } from "express";
import { AppError } from "../../core/errors/app-error.js";

import {
  completeInspection,
  getInspectionById,
  getPendingInspectionReceipts,
  getReceiptInspectionDetail,
  saveInspectionResults,
  startReceiptInspection,
} from "./service.js";

import {
  completeInspectionSchema,
  inspectionIdParamsSchema,
  receiptIdParamsSchema,
  saveInspectionResultsSchema,
  startInspectionSchema,
} from "./validation.js";

function getInspectorId(req: Request): string {
  const inspectorId = req.auth?.id;

  if (!inspectorId) {
    throw new AppError("Unauthenticated", 401, "UNAUTHENTICATED");
  }

  return inspectorId;
}

function validateParams<T>(
  result: { success: true; data: T } | { success: false },
  message: string,
  code: string,
): T {
  if (!result.success) {
    throw new AppError(message, 400, code);
  }

  return result.data;
}

function validateBody<T>(
  result:
    | { success: true; data: T }
    | {
        success: false;
        error: { issues: Array<{ message: string }> };
      },
  fallbackMessage: string,
  code: string,
): T {
  if (!result.success) {
    throw new AppError(
      result.error.issues[0]?.message ?? fallbackMessage,
      400,
      code,
    );
  }

  return result.data;
}

function sendSuccess(res: Response, data: unknown) {
  return res.json({
    success: true,
    data,
    timestamp: new Date().toISOString(),
  });
}

export async function getPendingInspectionsController(
  _req: Request,
  res: Response,
) {
  const data = await getPendingInspectionReceipts();

  return sendSuccess(res, data);
}

export async function getReceiptInspectionDetailController(
  req: Request,
  res: Response,
) {
  const params = validateParams(
    receiptIdParamsSchema.safeParse(req.params),
    "Invalid receipt ID",
    "INVALID_RECEIPT_ID",
  );

  const data = await getReceiptInspectionDetail(params.receiptId);

  return sendSuccess(res, data);
}

export async function startReceiptInspectionController(
  req: Request,
  res: Response,
) {
  const params = validateParams(
    receiptIdParamsSchema.safeParse(req.params),
    "Invalid receipt ID",
    "INVALID_RECEIPT_ID",
  );

  const body = validateBody(
    startInspectionSchema.safeParse(req.body),
    "Invalid inspection data",
    "INVALID_INSPECTION_DATA",
  );

  const data = await startReceiptInspection(
    params.receiptId,
    body,
    getInspectorId(req),
  );

  return sendSuccess(res, data);
}

export async function getInspectionController(req: Request, res: Response) {
  const params = validateParams(
    inspectionIdParamsSchema.safeParse(req.params),
    "Invalid inspection ID",
    "INVALID_INSPECTION_ID",
  );

  const data = await getInspectionById(params.id);

  return sendSuccess(res, data);
}

export async function saveInspectionResultsController(
  req: Request,
  res: Response,
) {
  const params = validateParams(
    inspectionIdParamsSchema.safeParse(req.params),
    "Invalid inspection ID",
    "INVALID_INSPECTION_ID",
  );

  const body = validateBody(
    saveInspectionResultsSchema.safeParse(req.body),
    "Invalid inspection results",
    "INVALID_INSPECTION_RESULTS",
  );

  const data = await saveInspectionResults(
    params.id,
    body,
    getInspectorId(req),
  );

  return sendSuccess(res, data);
}

export async function completeInspectionController(
  req: Request,
  res: Response,
) {
  const params = validateParams(
    inspectionIdParamsSchema.safeParse(req.params),
    "Invalid inspection ID",
    "INVALID_INSPECTION_ID",
  );

  const body = validateBody(
    completeInspectionSchema.safeParse(req.body),
    "Invalid inspection data",
    "INVALID_INSPECTION_DATA",
  );

  const data = await completeInspection(params.id, body, getInspectorId(req));

  return sendSuccess(res, data);
}
