import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AssignmentNotification } from './entities/assignment-notification.entity';

@Module({
  imports: [TypeOrmModule.forFeature([AssignmentNotification])],
  exports: [TypeOrmModule],
})
export class NotificationsModule {}
