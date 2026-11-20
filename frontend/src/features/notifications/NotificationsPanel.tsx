import {
  Bell,
  Check,
  CircleCheck,
  RefreshCw,
} from "lucide-react";

import {
  formatNotificationDate,
  formatNotificationRelativeTime,
  getNotificationEntityLabel,
  getNotificationHeadline,
} from "./format";
import type { NotificationItem } from "./types";

interface NotificationsPanelProps {
  notifications: NotificationItem[];
  unreadCount: number;
  loading: boolean;
  error: string | null;
  onOpen: (notification: NotificationItem) => void;
  onMarkAsRead: (notificationId: string) => Promise<boolean>;
  onMarkAllAsRead: () => Promise<boolean>;
  onRetry: () => void;
}

export default function NotificationsPanel({
  notifications,
  unreadCount,
  loading,
  error,
  onOpen,
  onMarkAsRead,
  onMarkAllAsRead,
  onRetry,
}: NotificationsPanelProps) {
  return (
    <div
      className="popover-panel notification-panel"
      role="region"
      aria-label="Danh sách thông báo"
    >
      <div className="notification-panel-heading">
        <div>
          <strong>Có gì mới hôm nay?</strong>
          <span>
            {unreadCount > 0
              ? `${unreadCount} thông báo chưa đọc`
              : ""}
          </span>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            className="notification-mark-all"
            onClick={() => void onMarkAllAsRead()}
          >
            <Check size={13} />
            Đọc tất cả
          </button>
        )}
      </div>

      {error && (
        <div className="notification-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={onRetry}>
            Thử lại
          </button>
        </div>
      )}

      {loading && notifications.length === 0 ? (
        <div className="notification-state" role="status">
          <RefreshCw size={17} className="refresh-spinning" />
          Đang tải thông báo...
        </div>
      ) : notifications.length === 0 ? (
        <div className="notification-empty">
          <Bell size={23} strokeWidth={1.5} />
          <strong>Rỗng</strong>
          <span>
            Hãy kiên nhẫn và chờ đợi tin tốt từ những người khác nhé.
          </span>
        </div>
      ) : (
        <div className="notification-list">
          {notifications.map((notification) => (
            <article
              className={`notification-item ${
                notification.isRead ? "is-read" : "is-unread"
              }`}
              key={notification.id}
            >
              <button
                type="button"
                className="notification-item-open"
                onClick={() => onOpen(notification)}
                aria-label={`Mở thông báo: ${getNotificationHeadline(notification)}`}
              >
                <span className="notification-status-dot" aria-hidden="true" />
                <span className="notification-item-copy">
                  <strong>{getNotificationHeadline(notification)}</strong>
                  <span className="notification-item-reference">
                    {getNotificationEntityLabel(notification.entityType)}
                    {notification.reference
                      ? ` · ${notification.reference}`
                      : ""}
                  </span>
                  <time
                    dateTime={notification.createdAt}
                    title={formatNotificationDate(notification.createdAt)}
                  >
                    {formatNotificationRelativeTime(notification.createdAt)}
                  </time>
                </span>
              </button>

              {notification.isRead ? (
                <span className="notification-read-label">
                  <CircleCheck size={14} />
                  Đã đọc
                </span>
              ) : (
                <button
                  type="button"
                  className="notification-mark-read"
                  title="Đánh dấu thông báo này đã đọc"
                  aria-label={`Đánh dấu đã đọc: ${getNotificationHeadline(notification)}`}
                  onClick={() => void onMarkAsRead(notification.id)}
                >
                  Đã đọc
                </button>
              )}
            </article>
          ))}
        </div>
      )}

      {notifications.length > 0 && (
        <div className="notification-panel-footer">
          Hiển thị tối đa 50 hoạt động gần nhất
        </div>
      )}
    </div>
  );
}
