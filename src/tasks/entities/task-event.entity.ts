import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { TaskEventType } from '../enums/task-event-type.enum';
import { TaskStatus } from '../enums/task-status.enum';
import { Task } from './task.entity';

@Entity('task_events')
export class TaskEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  taskId: string;

  @ManyToOne(() => Task, (task) => task.events)
  @JoinColumn({ name: 'taskId' })
  task: Task;

  @Column('uuid')
  actorId: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'actorId' })
  actor: User;

  @Column({ type: 'enum', enum: TaskEventType })
  type: TaskEventType;

  @Column({ type: 'enum', enum: TaskStatus, nullable: true })
  fromStatus: TaskStatus | null;

  @Column({ type: 'enum', enum: TaskStatus, nullable: true })
  toStatus: TaskStatus | null;

  @Column('uuid', { nullable: true })
  fromAssigneeId: string | null;

  @Column('uuid', { nullable: true })
  toAssigneeId: string | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, unknown> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
