import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TaskEvent } from './entities/task-event.entity';
import { Task } from './entities/task.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Task, TaskEvent])],
  exports: [TypeOrmModule],
})
export class TasksModule {}
