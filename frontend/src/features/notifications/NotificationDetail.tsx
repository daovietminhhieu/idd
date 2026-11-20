import { ArrowLeft, Bell, CalendarClock, FileText, UserRound } from "lucide-react";

import {
  formatNotificationDate,
  getNotificationAction,
  getNotificationEntityLabel,
} from "./format";
import type { NotificationItem } from "./types";

interface NotificationDetailProps {
  notification: NotificationItem;
  error?: string | null;
  onBack: () => void;
}

export default function NotificationDetail({
  notification,
  error,
  onBack,
}: NotificationDetailProps) {
  const reference = notification.reference || notification.entityId;

  return (
    <section className="notification-detail-page">
      <button
        type="button"
        className="notification-back-button"
        onClick={onBack}
      >
        <ArrowLeft size={17} />
        Quay lại
      </button>

      {error && (
        <div className="notification-detail-error" role="alert">
          Chưa thể đồng bộ trạng thái thông báo: {error}
        </div>
      )}

      <div className="notification-detail-card">
        <div className="notification-detail-topline">
          <span className="notification-detail-icon">
            <Bell size={21} />
          </span>
          <span
            className={`notification-detail-status ${
              notification.isRead ? "is-read" : "is-unread"
            }`}
          >
            {notification.isRead ? "Đã đọc" : "Chưa đọc"}
          </span>
        </div>

        <span className="notification-detail-eyebrow">CHI TIẾT THÔNG BÁO</span>
        <h1>
          {notification.actorName} {getNotificationAction(notification)}
        </h1>
        <p className="notification-detail-summary">
          {getNotificationEntityLabel(notification.entityType)} · {reference}
        </p>

        <dl className="notification-detail-fields">
          <div>
            <dt>
              <UserRound size={15} />
              Người thực hiện
            </dt>
            <dd>{notification.actorName}</dd>
          </div>
          <div>
            <dt>
              <FileText size={15} />
              Thao tác
            </dt>
            <dd>{getNotificationAction(notification)}</dd>
          </div>
          <div>
            <dt>
              <Bell size={15} />
              Đối tượng liên quan
            </dt>
            <dd>
              {getNotificationEntityLabel(notification.entityType)} · {reference}
            </dd>
          </div>
          <div>
            <dt>
              <CalendarClock size={15} />
              Thời điểm
            </dt>
            <dd>{formatNotificationDate(notification.createdAt)}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
