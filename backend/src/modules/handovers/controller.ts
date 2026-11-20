import type { Request, Response } from "express";

import { AppError } from "../../core/errors/app-error.js";

import { createHandoverSchema } from "./validation.js";

import {
  getHandovers,
  getHandoverById,
  getHandoverByIssueId,
  createHandover,
} from "./service.js";

export async function listHandovers(_req: Request, res: Response) {
  const data = await getHandovers();

  return res.json({
    success: true,
    data,
    timestamp: new Date().toISOString(),
  });
}

export async function getHandoverDetail(req: Request, res: Response) {
  const handoverId = req.params.handoverId;

  if (typeof handoverId !== "string") {
    res.status(400).json({
      success: false,
      message: "ID phiếu giao hàng không hợp lệ",
      timestamp: new Date().toISOString(),
    });
    return;
  }

  const data = await getHandoverById(handoverId);
  return res.json({
    success: true,
    data,
    timestamp: new Date().toISOString(),
  });
}

export async function getHandoverForIssue(req: Request, res: Response) {
  const issuesId = req.params.issueId;

  if (typeof issuesId !== "string") {
    res.status(400).json({
      success: false,
      message: "ID phiếu xuất không hợp lệ",
      timestamp: new Date().toISOString(),
    });
    return;
  }

  const data = await getHandoverByIssueId(issuesId);

  return res.json({
    success: true,
    data,
    timestamp: new Date().toISOString(),
  });
}

export async function createHandoverController(req: Request, res: Response) {
  const parsed = createHandoverSchema.safeParse(req.body);

  if (!parsed.success) {
    throw new AppError(
      parsed.error.issues[0]?.message ?? "Dữ liệu bàn giao không hợp lệ.",
      400,
    );
  }

  const operatorId = req.auth?.id;

  if (!operatorId) {
    throw new AppError("Không xác định được nhân viên bàn giao.", 401);
  }

  const issueId = req.params.issueId;

  if (typeof issueId !== "string") {
    throw new AppError("ID phiếu xuất không hợp lệ.", 400);
  }

  const data = await createHandover(issueId, operatorId, parsed.data);

  return res.status(201).json({
    success: true,
    data,
    timestamp: new Date().toISOString(),
  });
}
