export interface NotificationItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  reference: string | null;
  actorName: string;
  createdAt: string;
  status: string | null;
  isRead: boolean;
}

export interface NotificationListResult {
  notifications: NotificationItem[];
  unreadCount: number;
}
