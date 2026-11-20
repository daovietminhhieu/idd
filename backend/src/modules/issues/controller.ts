import type { Request, Response } from "express";

import { AppError } from "../../core/errors/app-error.js";

import { createIssueSchema, updateIssueSchema } from "./validation.js";

import {
  getIssues,
  getIssueById,
  createIssue,
  updateIssue,
  submitIssue,
  cancelIssue,
} from "./service.js";

function getUserId(req: Request): string {
  if (!req.auth?.id) {
    throw new AppError("Không xác định được người dùng.", 401);
  }

  return req.auth.id;
}

export async function listIssues(_req: Request, res: Response) {
  const data = await getIssues();

  return res.json({
    success: true,
    data,
    timestamp: new Date().toISOString(),
  });
}

export async function getIssueDetail(req: Request, res: Response) {
  const issueId = req.params.issueId;

  if (typeof issueId !== "string") {
    throw new AppError("ID phiếu xuất không hợp lệ.", 400);
  }

  const data = await getIssueById(issueId);

  return res.json({
    success: true,
    data,
    timestamp: new Date().toISOString(),
  });
}

export async function createIssueController(req: Request, res: Response) {
  const parsed = createIssueSchema.safeParse(req.body);

  if (!parsed.success) {
    throw new AppError(
      parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ.",
      400,
    );
  }

  const data = await createIssue(getUserId(req), parsed.data);

  return res.status(201).json({
    success: true,
    data,
    timestamp: new Date().toISOString(),
  });
}

export async function updateIssueController(req: Request, res: Response) {
  const parsed = updateIssueSchema.safeParse(req.body);

  if (!parsed.success) {
    throw new AppError(
      parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ.",
      400,
    );
  }

  const issueId = req.params.issueId;

  if (typeof issueId !== "string") {
    throw new AppError("ID phiếu xuất không hợp lệ.", 400);
  }

  const data = await updateIssue(issueId, parsed.data, getUserId(req));

  return res.json({
    success: true,
    data,
    timestamp: new Date().toISOString(),
  });
}

export async function submitIssueController(req: Request, res: Response) {
  const issueId = req.params.issueId;

  if (typeof issueId !== "string") {
    throw new AppError("ID phiếu xuất không hợp lệ.", 400);
  }

  const data = await submitIssue(issueId, getUserId(req));
  return res.json({
    success: true,
    data,
    timestamp: new Date().toISOString(),
  });
}

export async function cancelIssueController(req: Request, res: Response) {
  const issueId = req.params.issueId;

  if (typeof issueId !== "string") {
    throw new AppError("ID phiếu xuất không hợp lệ.", 400);
  }

  const data = await cancelIssue(issueId, getUserId(req));
  return res.json({
    success: true,
    data,
    timestamp: new Date().toISOString(),
  });
}
