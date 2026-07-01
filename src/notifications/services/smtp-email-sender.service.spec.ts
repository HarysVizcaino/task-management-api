import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import { AssignmentEmailInput } from './email-sender.interface';
import { SmtpEmailSender } from './smtp-email-sender.service';

jest.mock('nodemailer');

const config = {
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  SMTP_SECURE: 'false',
  SMTP_USER: '',
  SMTP_PASSWORD: '',
  MAIL_FROM: 'Task API <tasks@example.com>',
};

const buildConfigService = (overrides: Record<string, string> = {}) =>
  ({
    get: (key: string) => ({ ...config, ...overrides })[key],
  }) as unknown as ConfigService;

const input: AssignmentEmailInput = {
  to: 'worker@example.com',
  assigneeName: 'Worker',
  taskId: 'task-1',
  taskTitle: 'Do the thing',
  assignedByName: 'Manager',
};

describe('SmtpEmailSender', () => {
  let sendMail: jest.Mock;
  const createTransportMock = createTransport as jest.Mock;

  let verify: jest.Mock;

  beforeEach(() => {
    sendMail = jest.fn().mockResolvedValue({ messageId: 'abc-123' });
    verify = jest.fn().mockResolvedValue(true);
    createTransportMock.mockReset();
    createTransportMock.mockReturnValue({ sendMail, verify });
  });

  it('omits auth when SMTP_USER is empty', () => {
    new SmtpEmailSender(buildConfigService());

    expect(createTransportMock).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'localhost',
        port: 1025,
        secure: false,
      }),
    );
    expect(createTransportMock.mock.calls[0][0].auth).toBeUndefined();
  });

  it('includes auth and secure flag when configured', () => {
    new SmtpEmailSender(
      buildConfigService({
        SMTP_USER: 'user',
        SMTP_PASSWORD: 'secret',
        SMTP_SECURE: 'true',
      }),
    );

    expect(createTransportMock).toHaveBeenCalledWith(
      expect.objectContaining({
        secure: true,
        auth: { user: 'user', pass: 'secret' },
      }),
    );
  });

  it('sends with expected from, to and subject and returns messageId', async () => {
    const sender = new SmtpEmailSender(buildConfigService());

    const result = await sender.sendAssignmentEmail(input);

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'Task API <tasks@example.com>',
        to: 'worker@example.com',
        subject: 'You have been assigned a task: Do the thing',
      }),
    );
    expect(result).toEqual({ messageId: 'abc-123' });
  });

  it('rejects when sendMail rejects', async () => {
    sendMail.mockRejectedValue(new Error('SMTP down'));
    const sender = new SmtpEmailSender(buildConfigService());

    await expect(sender.sendAssignmentEmail(input)).rejects.toThrow(
      'SMTP down',
    );
  });

  it('verify returns true when transport verify succeeds', async () => {
    const sender = new SmtpEmailSender(buildConfigService());

    await expect(sender.verify()).resolves.toBe(true);
  });

  it('verify returns false when transport verify rejects', async () => {
    verify.mockRejectedValue(new Error('connection refused'));
    const sender = new SmtpEmailSender(buildConfigService());

    await expect(sender.verify()).resolves.toBe(false);
  });
});
