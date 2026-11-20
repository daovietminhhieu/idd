import { z } from "zod";
import type { Request, Response } from "express";

import { AppError } from "../../core/errors/app-error.js";

import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "./service.js";

const notificationParamsSchema = z.object({
  notificationId: z.uuid(),
});

function getUserId(req: Request): string {
  if (!req.auth?.id) {
    throw new AppError("Yêu cầu đăng nhập.", 401, "UNAUTHENTICATED");
  }

  return req.auth.id;
}

export async function getNotificationsController(
  req: Request,
  res: Response,
): Promise<void> {
  const result = await getNotifications(getUserId(req));

  res.status(200).json({
    success: true,
    data: result.notifications,
    unreadCount: result.unreadCount,
    timestamp: new Date().toISOString(),
  });
}

export async function markNotificationReadController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = notificationParamsSchema.safeParse(req.params);

  if (!validation.success) {
    throw new AppError(
      validation.error.issues[0]?.message ?? "ID thông báo không hợp lệ.",
      400,
      "VALIDATION_ERROR",
    );
  }

  const unreadCount = await markNotificationRead(
    getUserId(req),
    validation.data.notificationId,
  );

  res.status(200).json({
    success: true,
    data: { unreadCount },
    timestamp: new Date().toISOString(),
  });
}

export async function markAllNotificationsReadController(
  req: Request,
  res: Response,
): Promise<void> {
  const unreadCount = await markAllNotificationsRead(getUserId(req));

  res.status(200).json({
    success: true,
    data: { unreadCount },
    timestamp: new Date().toISOString(),
  });
}
