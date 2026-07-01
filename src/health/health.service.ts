import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { EMAIL_SENDER } from '../notifications/services/email-sender.interface';
import type { EmailSender } from '../notifications/services/email-sender.interface';

export interface ReadinessResult {
  status: 'ok' | 'degraded';
  db: 'up' | 'down';
  smtp: 'up' | 'degraded';
}

@Injectable()
export class HealthService {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(EMAIL_SENDER) private readonly emailSender: EmailSender,
  ) {}

  async readiness(): Promise<ReadinessResult> {
    const [dbUp, smtpUp] = await Promise.all([
      this.checkDb(),
      this.checkSmtp(),
    ]);

    return {
      status: dbUp ? 'ok' : 'degraded',
      db: dbUp ? 'up' : 'down',
      smtp: smtpUp ? 'up' : 'degraded',
    };
  }

  private async checkDb(): Promise<boolean> {
    try {
      await this.dataSource.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  private async checkSmtp(): Promise<boolean> {
    try {
      return await this.emailSender.verify();
    } catch {
      return false;
    }
  }
}
