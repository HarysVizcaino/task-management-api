import { Injectable } from '@nestjs/common';
import {
  AssignmentEmailInput,
  EmailSender,
  EmailSendResult,
} from './email-sender.interface';

@Injectable()
export class InMemoryEmailSender implements EmailSender {
  readonly sent: AssignmentEmailInput[] = [];
  failNext = false;

  async sendAssignmentEmail(
    input: AssignmentEmailInput,
  ): Promise<EmailSendResult> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('Simulated SMTP failure');
    }

    this.sent.push(input);
    return { messageId: `in-memory-${this.sent.length}` };
  }

  async verify(): Promise<boolean> {
    return true;
  }
}
