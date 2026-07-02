import { Logger } from '@nestjs/common';
import { AssignmentNotification } from '../entities/assignment-notification.entity';
import { NotificationStatus } from '../enums/notification-status.enum';
import { AssignmentEmailInput } from './email-sender.interface';
import { InMemoryEmailSender } from './in-memory-email-sender.service';
import { NotificationService } from './notification.service';

describe('NotificationService', () => {
  let emailSender: InMemoryEmailSender;
  let repo: { save: jest.Mock };
  let service: NotificationService;

  const input: AssignmentEmailInput = {
    to: 'worker@example.com',
    assigneeName: 'Worker',
    taskId: 'task-1',
    taskTitle: 'Do the thing',
    assignedByName: 'Manager',
  };

  const newNotification = (): AssignmentNotification => {
    const notification = new AssignmentNotification();
    notification.id = 'notif-1';
    notification.taskId = 'task-1';
    notification.assigneeId = 'worker-1';
    notification.recipientEmail = 'worker@example.com';
    notification.status = NotificationStatus.PENDING;
    notification.providerMessageId = null;
    notification.failureReason = null;
    notification.sentAt = null;
    return notification;
  };

  beforeEach(() => {
    emailSender = new InMemoryEmailSender();
    repo = { save: jest.fn((entity) => Promise.resolve(entity)) };
    service = new NotificationService(repo as never, emailSender);
  });

  it('marks the notification SENT when the sender resolves', async () => {
    const settled = await service.dispatch(newNotification(), input);

    expect(settled.status).toBe(NotificationStatus.SENT);
    expect(settled.providerMessageId).toBe('in-memory-1');
    expect(settled.sentAt).toBeInstanceOf(Date);
    expect(settled.failureReason).toBeNull();
    expect(repo.save).toHaveBeenCalledWith(settled);
    expect(emailSender.sent).toHaveLength(1);
  });

  it('marks the notification FAILED when the sender throws', async () => {
    emailSender.failNext = true;

    const settled = await service.dispatch(newNotification(), input);

    expect(settled.status).toBe(NotificationStatus.FAILED);
    expect(settled.failureReason).toBe('Simulated SMTP failure');
    expect(settled.sentAt).toBeNull();
    expect(settled.providerMessageId).toBeNull();
    expect(repo.save).toHaveBeenCalledWith(settled);
  });

  it('logs a warning with the notification context when the sender throws', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    emailSender.failNext = true;

    await service.dispatch(newNotification(), input);

    expect(warn).toHaveBeenCalledTimes(1);
    const message = String(warn.mock.calls[0][0]);
    expect(message).toContain('notif-1');
    expect(message).toContain('task-1');
    expect(message).toContain('Simulated SMTP failure');
    warn.mockRestore();
  });

  it('does not log a warning when the sender resolves', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    await service.dispatch(newNotification(), input);

    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
