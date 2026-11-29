import type { Request, Response } from "express";

import { AppError } from "../../core/errors/app-error.js";

import { createUserReportSchema, userReportListQuerySchema } from "./validation.js";
import { createUserReport, getUserReports } from "./service.js";

function getUserId(req: Request): string {
  if (!req.auth?.id) {
    throw new AppError("Yêu cầu đăng nhập.", 401, "UNAUTHENTICATED");
  }

  return req.auth.id;
}

export async function createUserReportController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = createUserReportSchema.safeParse(req.body);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Nội dung report không hợp lệ.",
      400,
      "VALIDATION_ERROR",
    );
  }

  const report = await createUserReport(getUserId(req), validation.data);

  res.status(201).json({
    success: true,
    data: report,
    timestamp: new Date().toISOString(),
  });
}

export async function getUserReportsController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = userReportListQuerySchema.safeParse(req.query);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "Tham số phân trang không hợp lệ.",
      400,
      "VALIDATION_ERROR",
    );
  }

  const result = await getUserReports(validation.data);

  res.status(200).json({
    success: true,
    data: result.items,
    pagination: result.pagination,
    timestamp: new Date().toISOString(),
  });
}
