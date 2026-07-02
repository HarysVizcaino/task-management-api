import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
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

  @Index()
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

  private static base(task: Task, actor: User, type: TaskEventType): TaskEvent {
    const event = new TaskEvent();
    event.taskId = task.id;
    event.actorId = actor.id;
    event.type = type;
    return event;
  }

  static created(task: Task, actor: User): TaskEvent {
    const event = this.base(task, actor, TaskEventType.CREATED);
    event.toStatus = task.status;
    return event;
  }

  static assigned(task: Task, actor: User, toAssigneeId: string): TaskEvent {
    const event = this.base(task, actor, TaskEventType.ASSIGNED);
    event.toStatus = TaskStatus.ASSIGNED;
    event.toAssigneeId = toAssigneeId;
    return event;
  }

  static reassigned(
    task: Task,
    actor: User,
    fromAssigneeId: string,
    toAssigneeId: string,
  ): TaskEvent {
    const event = this.base(task, actor, TaskEventType.REASSIGNED);
    event.toStatus = TaskStatus.ASSIGNED;
    event.fromAssigneeId = fromAssigneeId;
    event.toAssigneeId = toAssigneeId;
    return event;
  }

  static statusChanged(
    task: Task,
    actor: User,
    fromStatus: TaskStatus,
    toStatus: TaskStatus,
  ): TaskEvent {
    const event = this.base(task, actor, TaskEventType.STATUS_CHANGED);
    event.fromStatus = fromStatus;
    event.toStatus = toStatus;
    return event;
  }

  static completed(task: Task, actor: User, fromStatus: TaskStatus): TaskEvent {
    const event = this.base(task, actor, TaskEventType.COMPLETED);
    event.fromStatus = fromStatus;
    event.toStatus = TaskStatus.COMPLETED;
    return event;
  }

  static reopened(
    task: Task,
    actor: User,
    fromStatus: TaskStatus,
    reason: string,
  ): TaskEvent {
    const event = this.base(task, actor, TaskEventType.REOPENED);
    event.fromStatus = fromStatus;
    event.toStatus = TaskStatus.ASSIGNED;
    event.metadata = { reason };
    return event;
  }
}
