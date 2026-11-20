import type { NotificationItem } from "./types";

export function getNotificationAction(notification: NotificationItem): string {
  switch (notification.action) {
    case "notification.receipt.created":
      return "đã tạo phiếu nhập";
    case "notification.receipt.updated":
      return "đã cập nhật phiếu nhập";
    case "notification.receipt.submitted":
      return "đã gửi phiếu nhập để kiểm tra";
    case "notification.receipt.cancelled":
      return "đã hủy phiếu nhập";
    case "notification.receipt.approved":
      return notification.status === "PARTIALLY_APPROVED"
        ? "đã duyệt một phần phiếu nhập"
        : "đã duyệt phiếu nhập";
    case "notification.receipt.rejected":
      return "đã từ chối phiếu nhập";
    case "notification.issue.created":
      return "đã tạo phiếu xuất";
    case "notification.issue.updated":
      return "đã cập nhật phiếu xuất";
    case "notification.issue.submitted":
      return "đã gửi phiếu xuất để duyệt";
    case "notification.issue.cancelled":
      return "đã hủy phiếu xuất";
    case "notification.issue.approved":
      return notification.status === "PARTIALLY_APPROVED"
        ? "đã duyệt một phần phiếu xuất"
        : "đã duyệt phiếu xuất";
    case "notification.issue.rejected":
      return "đã từ chối phiếu xuất";
    case "notification.inspection.started":
      return "đã bắt đầu kiểm tra phiếu nhập";
    case "notification.inspection.results_saved":
      return "đã cập nhật kết quả kiểm tra phiếu nhập";
    case "notification.inspection.completed":
      return notification.status === "FAILED"
        ? "đã hoàn tất kiểm tra phiếu nhập với kết quả không đạt"
        : "đã hoàn tất kiểm tra phiếu nhập với kết quả đạt";
    case "notification.handover.created":
      return "đã bàn giao phiếu xuất";
    default:
      return "đã thực hiện một thao tác";
  }
}

export function getNotificationHeadline(
  notification: NotificationItem,
): string {
  return `${notification.actorName} ${getNotificationAction(notification)}`;
}

export function getNotificationEntityLabel(
  entityType: string,
): string {
  if (entityType === "receipt") return "Phiếu nhập";
  if (entityType === "issue") return "Phiếu xuất";
  return "Hoạt động nghiệp vụ";
}

export function formatNotificationDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Thời điểm không xác định";

  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "full",
    timeStyle: "medium",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

export function formatNotificationRelativeTime(value: string): string {
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return "Không rõ thời gian";

  const minutes = Math.floor((Date.now() - timestamp) / 60_000);
  if (minutes < 1) return "Vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} ngày trước`;

  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(timestamp));
}
