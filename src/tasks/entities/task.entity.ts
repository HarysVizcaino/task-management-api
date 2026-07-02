import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';
import { DomainError } from '../../common/errors/domain-error';
import { ErrorCode } from '../../common/errors/error-code.enum';
import { User } from '../../users/entities/user.entity';
import { TaskStatus } from '../enums/task-status.enum';
import { TaskTransitionPolicy } from '../services/task-transition.policy';
import { TaskEvent } from './task-event.entity';

@Entity('tasks')
export class Task {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 120 })
  title: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Index()
  @Column({ type: 'enum', enum: TaskStatus, default: TaskStatus.UNASSIGNED })
  status: TaskStatus;

  @Index()
  @Column('uuid')
  creatorId: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'creatorId' })
  creator: User;

  @Index()
  @Column('uuid', { nullable: true })
  assigneeId: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'assigneeId' })
  assignee: User | null;

  @Column({ type: 'timestamptz', nullable: true })
  assignedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  completedAt: Date | null;

  @VersionColumn({ default: 1 })
  version: number;

  @OneToMany(() => TaskEvent, (event) => event.task)
  events: TaskEvent[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  isAssignedTo(user: User): boolean {
    return this.assigneeId !== null && this.assigneeId === user.id;
  }

  assignTo(assignee: User, assignedBy: User): TaskEvent {
    if (!assignedBy.isManager()) {
      throw DomainError.forbidden('Only managers can assign tasks');
    }
    if (!assignee.isWorker()) {
      throw DomainError.conflict(
        ErrorCode.ASSIGNEE_MUST_BE_WORKER,
        'Tasks can only be assigned to workers',
      );
    }
    if (this.status === TaskStatus.COMPLETED) {
      throw DomainError.conflict(
        ErrorCode.TASK_ALREADY_COMPLETED,
        'Completed tasks cannot be reassigned; reopen it first',
      );
    }
    if (this.status === TaskStatus.IN_PROGRESS) {
      throw DomainError.conflict(
        ErrorCode.TASK_IN_PROGRESS_CANNOT_BE_REASSIGNED,
        'In-progress tasks cannot be reassigned; reopen it first',
      );
    }

    const previousAssigneeId = this.assigneeId;
    this.assigneeId = assignee.id;
    this.assignedAt = new Date();
    this.status = TaskStatus.ASSIGNED;

    return previousAssigneeId
      ? TaskEvent.reassigned(this, assignedBy, previousAssigneeId, assignee.id)
      : TaskEvent.assigned(this, assignedBy, assignee.id);
  }

  changeStatus(nextStatus: TaskStatus, actor: User): TaskEvent {
    if (!this.isAssignedTo(actor)) {
      throw DomainError.forbidden(
        'Only the assigned worker can advance this task',
      );
    }
    TaskTransitionPolicy.assertCanMove(this.status, nextStatus);

    const previousStatus = this.status;
    this.status = nextStatus;

    if (nextStatus === TaskStatus.COMPLETED) {
      this.completedAt = new Date();
      return TaskEvent.completed(this, actor, previousStatus);
    }

    return TaskEvent.statusChanged(this, actor, previousStatus, nextStatus);
  }

  reopen(actor: User, reason: string): TaskEvent {
    if (!actor.isManager()) {
      throw DomainError.forbidden('Only managers can reopen tasks');
    }
    if (!reason || reason.trim().length === 0) {
      throw DomainError.badRequest(
        ErrorCode.REOPEN_REASON_REQUIRED,
        'A reason is required to reopen a task',
      );
    }
    TaskTransitionPolicy.assertCanReopen(this.status);

    const previousStatus = this.status;
    this.status = TaskStatus.ASSIGNED;
    if (previousStatus === TaskStatus.COMPLETED) {
      this.completedAt = null;
    }

    return TaskEvent.reopened(this, actor, previousStatus, reason);
  }
}
