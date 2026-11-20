import api from "../../lib/api";

import type { NotificationItem } from "./types";

interface ApiResponse<T> {
  success: boolean;
  data: T;
  unreadCount?: number;
}

export async function getNotifications() {
  const response = await api.get<ApiResponse<NotificationItem[]>>(
    "/notifications",
  );

  if (typeof response.data.unreadCount !== "number") {
    throw new Error("Máy chủ trả về số thông báo chưa đọc không hợp lệ.");
  }

  return {
    notifications: response.data.data,
    unreadCount: response.data.unreadCount,
  };
}

export async function markNotificationRead(notificationId: string) {
  const response = await api.post<ApiResponse<{ unreadCount: number }>>(
    `/notifications/${encodeURIComponent(notificationId)}/read`,
  );
  return response.data.data.unreadCount;
}

export async function markAllNotificationsRead() {
  const response = await api.post<ApiResponse<{ unreadCount: number }>>(
    "/notifications/read-all",
  );
  return response.data.data.unreadCount;
}
