import type { Request, Response } from "express";

import { AppError } from "../../core/errors/app-error.js";

import { approveIssueSchema, rejectIssueSchema } from "./validation.js";

import {
  getPendingIssueApprovals,
  getIssueApprovalDetail,
  approveIssue,
  rejectIssue,
} from "./service.js";

export async function listPendingIssueApprovals(_req: Request, res: Response) {
  const data = await getPendingIssueApprovals();

  return res.json({
    success: true,
    data,
    timestamp: new Date().toISOString(),
  });
}

export async function getIssueApprovalDetailController(
  req: Request,
  res: Response,
) {
  const issueId = req.params.issueId;

  if (typeof issueId !== "string") {
    throw new AppError("ID phiếu xuất không hợp lệ.", 400);
  }

  const data = await getIssueApprovalDetail(issueId);

  return res.json({
    success: true,
    data,
    timestamp: new Date().toISOString(),
  });
}

export async function approveIssueController(req: Request, res: Response) {
  const issueId = req.params.issueId;

  if (typeof issueId !== "string") {
    throw new AppError("ID phiếu xuất không hợp lệ.", 400);
  }

  const parsed = approveIssueSchema.safeParse(req.body);

  if (!parsed.success) {
    throw new AppError(
      parsed.error.issues[0]?.message ?? "Dữ liệu duyệt không hợp lệ.",
      400,
    );
  }

  const userId = req.auth?.id;

  if (!userId) {
    throw new AppError("Không xác định được người duyệt.", 401);
  }

  const data = await approveIssue(issueId, userId, parsed.data);

  return res.json({
    success: true,
    data,
    timestamp: new Date().toISOString(),
  });
}

export async function rejectIssueController(req: Request, res: Response) {
  const issueId = req.params.issueId;

  if (typeof issueId !== "string") {
    throw new AppError("ID phiếu xuất không hợp lệ.", 400);
  }

  const parsed = rejectIssueSchema.safeParse(req.body);

  if (!parsed.success) {
    throw new AppError(
      parsed.error.issues[0]?.message ?? "Dữ liệu từ chối không hợp lệ.",
      400,
    );
  }

  const userId = req.auth?.id;

  if (!userId) {
    throw new AppError("Không xác định được người duyệt.", 401);
  }

  const data = await rejectIssue(issueId, userId, parsed.data);

  return res.json({
    success: true,
    data,
    timestamp: new Date().toISOString(),
  });
}
