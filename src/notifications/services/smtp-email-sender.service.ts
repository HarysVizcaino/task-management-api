import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';
import {
  AssignmentEmailInput,
  EmailSender,
  EmailSendResult,
} from './email-sender.interface';

@Injectable()
export class SmtpEmailSender implements EmailSender {
  private readonly transport: Transporter;
  private readonly from: string;

  constructor(private readonly config: ConfigService) {
    const user = this.config.get<string>('SMTP_USER');
    const pass = this.config.get<string>('SMTP_PASSWORD');

    this.transport = createTransport({
      host: this.config.get<string>('SMTP_HOST'),
      port: Number(this.config.get<string>('SMTP_PORT')),
      secure: this.config.get<string>('SMTP_SECURE') === 'true',
      ...(user ? { auth: { user, pass } } : {}),
    });

    this.from = this.config.get<string>('MAIL_FROM') ?? '';
  }

  async sendAssignmentEmail(
    input: AssignmentEmailInput,
  ): Promise<EmailSendResult> {
    const info = await this.transport.sendMail({
      from: this.from,
      to: input.to,
      subject: `You have been assigned a task: ${input.taskTitle}`,
      text:
        `Hi ${input.assigneeName},\n\n` +
        `${input.assignedByName} assigned you the task "${input.taskTitle}" (id: ${input.taskId}).\n\n` +
        `Please review it in the Task Management API.`,
    });

    return { messageId: info.messageId };
  }

  async verify(): Promise<boolean> {
    try {
      await this.transport.verify();
      return true;
    } catch {
      return false;
    }
  }
}
