import { useCallback, useEffect, useRef, useState } from "react";

import { useAuthStore } from "../../stores/auth";

import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "./service";
import type { NotificationItem } from "./types";

interface NotificationsState {
  ownerId: string | null;
  notifications: NotificationItem[];
  unreadCount: number;
  loading: boolean;
  error: string | null;
}

const initialState: NotificationsState = {
  ownerId: null,
  notifications: [],
  unreadCount: 0,
  loading: true,
  error: null,
};

function getErrorMessage(error: unknown): string {
  if (typeof error === "object" && error !== null && "response" in error) {
    const response = (
      error as {
        response?: {
          status?: number;
          data?: { error?: { message?: string }; message?: string };
        };
      }
    ).response;

    if (response?.status === 401) {
      useAuthStore.getState().logout();
      return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
    }

    return (
      response?.data?.error?.message ||
      response?.data?.message ||
      "Không thể tải thông báo từ máy chủ."
    );
  }

  return error instanceof Error
    ? error.message
    : "Đã xảy ra lỗi khi xử lý thông báo.";
}

export function useNotifications(userId?: string) {
  const [state, setState] = useState<NotificationsState>(initialState);
  const requestVersion = useRef(0);

  const refreshNotifications = useCallback(async () => {
    if (!userId) return;
    const version = ++requestVersion.current;

    try {
      const result = await getNotifications();
      if (version === requestVersion.current) {
        setState({
          ...result,
          ownerId: userId,
          loading: false,
          error: null,
        });
      }
    } catch (error) {
      const message = getErrorMessage(error);
      console.error("Unable to load notifications.", error);
      if (version === requestVersion.current) {
        setState((previous) => ({
          ...previous,
          ownerId: userId,
          loading: false,
          error: message,
        }));
      }
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      return;
    }

    let active = true;
    const loadNotifications = async () => {
      const version = ++requestVersion.current;
      try {
        const result = await getNotifications();
        if (active && version === requestVersion.current) {
          setState({
            ...result,
            ownerId: userId,
            loading: false,
            error: null,
          });
        }
      } catch (error) {
        if (!active || version !== requestVersion.current) return;
        const message = getErrorMessage(error);
        console.error("Unable to load notifications.", error);
        setState((previous) => ({
          ...previous,
          ownerId: userId,
          loading: false,
          error: message,
        }));
      }
    };

    void loadNotifications();

    const intervalId = window.setInterval(() => {
      void loadNotifications();
    }, 30_000);
    const handleFocus = () => void loadNotifications();
    window.addEventListener("focus", handleFocus);

    return () => {
      active = false;
      requestVersion.current += 1;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleFocus);
    };
  }, [userId]);

  const markAsRead = useCallback(async (notificationId: string) => {
    if (!userId) return false;
    const version = ++requestVersion.current;

    try {
      const unreadCount = await markNotificationRead(notificationId);
      if (version === requestVersion.current) {
        setState((previous) =>
          previous.ownerId !== userId
            ? previous
            : {
                ...previous,
                unreadCount,
                error: null,
                notifications: previous.notifications.map((notification) =>
                  notification.id === notificationId
                    ? { ...notification, isRead: true }
                    : notification,
                ),
              },
        );
      }
      return true;
    } catch (error) {
      const message = getErrorMessage(error);
      console.error("Unable to mark notification as read.", error);
      if (version === requestVersion.current) {
        setState((previous) =>
          previous.ownerId === userId
            ? { ...previous, error: message }
            : previous,
        );
      }
      return false;
    }
  }, [userId]);

  const markAllAsRead = useCallback(async () => {
    if (!userId) return false;
    const version = ++requestVersion.current;

    try {
      const unreadCount = await markAllNotificationsRead();
      if (version === requestVersion.current) {
        setState((previous) =>
          previous.ownerId !== userId
            ? previous
            : {
                ...previous,
                unreadCount,
                error: null,
                notifications: previous.notifications.map((notification) => ({
                  ...notification,
                  isRead: true,
                })),
              },
        );
      }
      return true;
    } catch (error) {
      const message = getErrorMessage(error);
      console.error("Unable to mark all notifications as read.", error);
      if (version === requestVersion.current) {
        setState((previous) =>
          previous.ownerId === userId
            ? { ...previous, error: message }
            : previous,
        );
      }
      return false;
    }
  }, [userId]);

  return {
    ...(state.ownerId === userId ? state : initialState),
    refreshNotifications,
    markAsRead,
    markAllAsRead,
  };
}
