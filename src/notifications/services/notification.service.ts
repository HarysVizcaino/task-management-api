import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AssignmentNotification } from '../entities/assignment-notification.entity';
import { NotificationStatus } from '../enums/notification-status.enum';
import { AssignmentEmailInput, EMAIL_SENDER } from './email-sender.interface';
import type { EmailSender } from './email-sender.interface';

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @InjectRepository(AssignmentNotification)
    private readonly notifications: Repository<AssignmentNotification>,
    @Inject(EMAIL_SENDER) private readonly emailSender: EmailSender,
  ) {}

  async dispatch(
    notification: AssignmentNotification,
    input: AssignmentEmailInput,
  ): Promise<AssignmentNotification> {
    try {
      const result = await this.emailSender.sendAssignmentEmail(input);
      notification.status = NotificationStatus.SENT;
      notification.providerMessageId = result.messageId;
      notification.sentAt = new Date();
      notification.failureReason = null;
    } catch (error) {
      notification.status = NotificationStatus.FAILED;
      notification.failureReason =
        error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Notification ${notification.id} for task ${notification.taskId} failed to send to ${notification.recipientEmail}: ${notification.failureReason}`,
      );
    }

    return this.notifications.save(notification);
  }
}
