import { DomainError } from '../../common/errors/domain-error';
import { ErrorCode } from '../../common/errors/error-code.enum';
import { TaskStatus } from '../enums/task-status.enum';

export class TaskTransitionPolicy {
  private static readonly ADVANCES: Partial<Record<TaskStatus, TaskStatus[]>> =
    {
      [TaskStatus.ASSIGNED]: [TaskStatus.IN_PROGRESS],
      [TaskStatus.IN_PROGRESS]: [TaskStatus.COMPLETED],
    };

  private static readonly REOPENABLE: TaskStatus[] = [
    TaskStatus.IN_PROGRESS,
    TaskStatus.COMPLETED,
  ];

  static canMove(from: TaskStatus, to: TaskStatus): boolean {
    return (this.ADVANCES[from] ?? []).includes(to);
  }

  static assertCanMove(from: TaskStatus, to: TaskStatus): void {
    if (!this.canMove(from, to)) {
      throw DomainError.conflict(
        ErrorCode.INVALID_STATUS_TRANSITION,
        `Task cannot move from ${from} to ${to}.`,
        { from, to },
      );
    }
  }

  static assertCanReopen(from: TaskStatus): void {
    if (!this.REOPENABLE.includes(from)) {
      throw DomainError.conflict(
        ErrorCode.NOTHING_TO_REOPEN,
        `A task in status ${from} has nothing to reopen.`,
        { from },
      );
    }
  }
}
