import { DomainError } from '../../common/errors/domain-error';
import { ErrorCode } from '../../common/errors/error-code.enum';
import { User } from '../../users/entities/user.entity';
import { Task } from '../entities/task.entity';

export class TaskPermissionPolicy {
  static assertCanViewTask(user: User, task: Task): void {
    if (user.isManager()) {
      return;
    }
    if (task.assigneeId !== user.id) {
      throw DomainError.notFound(ErrorCode.TASK_NOT_FOUND, 'Task not found');
    }
  }

  static assertCanListAllTasks(user: User): void {
    if (!user.isManager()) {
      throw DomainError.forbidden('Only managers can list every task');
    }
  }

  static assertCanCreateTask(user: User): void {
    if (!user.isManager()) {
      throw DomainError.forbidden('Only managers can create tasks');
    }
  }

  static assertCanAssign(user: User): void {
    if (!user.isManager()) {
      throw DomainError.forbidden('Only managers can assign tasks');
    }
  }
}
