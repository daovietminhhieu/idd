import { Prisma } from "@prisma/client";

import { prisma } from "../../config/database.js";
import { AppError } from "../../core/errors/app-error.js";

const notificationWhere = {
  action: { startsWith: "notification." },
} satisfies Prisma.AuditLogWhereInput;

function getReference(value: Prisma.JsonValue | null): string | null {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return null;
  }

  const reference = value.reference;
  return typeof reference === "string" ? reference : null;
}

function getStatus(value: Prisma.JsonValue | null): string | null {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return null;
  }

  const status = value.status;
  return typeof status === "string" ? status : null;
}

export async function getNotifications(userId: string) {
  const [records, unreadCount] = await prisma.$transaction([
    prisma.auditLog.findMany({
      where: notificationWhere,
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        newData: true,
        createdAt: true,
        user: { select: { fullName: true } },
        notificationReads: {
          where: { userId },
          select: { readAt: true },
          take: 1,
        },
      },
    }),
    prisma.auditLog.count({
      where: {
        ...notificationWhere,
        notificationReads: { none: { userId } },
      },
    }),
  ]);

  return {
    notifications: records.map((record) => ({
      id: record.id,
      action: record.action,
      entityType: record.entityType,
      entityId: record.entityId,
      reference: getReference(record.newData),
      status: getStatus(record.newData),
      actorName: record.user?.fullName ?? "Người dùng không xác định",
      createdAt: record.createdAt.toISOString(),
      isRead: record.notificationReads.length > 0,
    })),
    unreadCount,
  };
}

export async function markNotificationRead(
  userId: string,
  notificationId: string,
) {
  return prisma.$transaction(async (tx) => {
    const notification = await tx.auditLog.findFirst({
      where: { id: notificationId, ...notificationWhere },
      select: { id: true },
    });

    if (!notification) {
      throw new AppError("Không tìm thấy thông báo.", 404, "NOTIFICATION_NOT_FOUND");
    }

    await tx.notificationRead.createMany({
      data: [{ userId, auditLogId: notificationId }],
      skipDuplicates: true,
    });

    return tx.auditLog.count({
      where: {
        ...notificationWhere,
        notificationReads: { none: { userId } },
      },
    });
  });
}

export async function markAllNotificationsRead(userId: string) {
  return prisma.$transaction(async (tx) => {
    const notifications = await tx.auditLog.findMany({
      where: notificationWhere,
      select: { id: true },
    });

    if (notifications.length > 0) {
      await tx.notificationRead.createMany({
        data: notifications.map(({ id }) => ({
          userId,
          auditLogId: id,
        })),
        skipDuplicates: true,
      });
    }

    return tx.auditLog.count({
      where: {
        ...notificationWhere,
        notificationReads: { none: { userId } },
      },
    });
  });
}
