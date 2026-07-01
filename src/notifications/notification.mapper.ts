import { AssignmentNotification } from './entities/assignment-notification.entity';
import { NotificationStatus } from './enums/notification-status.enum';

export interface NotificationResponse {
  id: string;
  status: NotificationStatus;
  recipientEmail: string;
  sentAt?: Date;
  providerMessageId?: string;
  failureReason?: string;
}

export function toNotificationResponse(
  notification: AssignmentNotification,
): NotificationResponse {
  const response: NotificationResponse = {
    id: notification.id,
    status: notification.status,
    recipientEmail: notification.recipientEmail,
  };

  if (notification.sentAt) {
    response.sentAt = notification.sentAt;
  }
  if (notification.providerMessageId) {
    response.providerMessageId = notification.providerMessageId;
  }
  if (notification.failureReason) {
    response.failureReason = notification.failureReason;
  }

  return response;
}
