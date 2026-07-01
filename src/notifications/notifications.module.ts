import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AssignmentNotification } from './entities/assignment-notification.entity';
import { EMAIL_SENDER } from './services/email-sender.interface';
import { SmtpEmailSender } from './services/smtp-email-sender.service';

@Module({
  imports: [TypeOrmModule.forFeature([AssignmentNotification])],
  providers: [
    SmtpEmailSender,
    { provide: EMAIL_SENDER, useClass: SmtpEmailSender },
  ],
  exports: [TypeOrmModule, EMAIL_SENDER],
})
export class NotificationsModule {}
