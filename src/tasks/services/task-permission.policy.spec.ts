import { DomainError } from '../../common/errors/domain-error';
import { ErrorCode } from '../../common/errors/error-code.enum';
import { User } from '../../users/entities/user.entity';
import { UserRole } from '../../users/enums/user-role.enum';
import { Task } from '../entities/task.entity';
import { TaskStatus } from '../enums/task-status.enum';
import { TaskPermissionPolicy } from './task-permission.policy';

function user(id: string, role: UserRole): User {
  return Object.assign(new User(), { id, role, isActive: true });
}

function task(assigneeId: string | null): Task {
  return Object.assign(new Task(), {
    id: 't1',
    status: TaskStatus.ASSIGNED,
    assigneeId,
  });
}

const manager = user('m1', UserRole.MANAGER);
const worker = user('w1', UserRole.WORKER);
const otherWorker = user('w2', UserRole.WORKER);

describe('TaskPermissionPolicy', () => {
  describe('assertCanViewTask', () => {
    it('lets a manager view any task', () => {
      expect(() =>
        TaskPermissionPolicy.assertCanViewTask(manager, task('w1')),
      ).not.toThrow();
    });

    it('lets a worker view their own task', () => {
      expect(() =>
        TaskPermissionPolicy.assertCanViewTask(worker, task('w1')),
      ).not.toThrow();
    });

    it("returns 404 TASK_NOT_FOUND (not 403) when a worker views another's task", () => {
      try {
        TaskPermissionPolicy.assertCanViewTask(otherWorker, task('w1'));
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).code).toBe(ErrorCode.TASK_NOT_FOUND);
        expect((err as DomainError).getStatus()).toBe(404);
        return;
      }
      throw new Error('Expected DomainError TASK_NOT_FOUND');
    });
  });

  describe('assertCanListAllTasks', () => {
    it('allows a manager', () => {
      expect(() =>
        TaskPermissionPolicy.assertCanListAllTasks(manager),
      ).not.toThrow();
    });

    it('forbids a worker (403 FORBIDDEN_ROLE)', () => {
      try {
        TaskPermissionPolicy.assertCanListAllTasks(worker);
      } catch (err) {
        expect((err as DomainError).code).toBe(ErrorCode.FORBIDDEN_ROLE);
        expect((err as DomainError).getStatus()).toBe(403);
        return;
      }
      throw new Error('Expected DomainError FORBIDDEN_ROLE');
    });
  });

  describe('assertCanCreateTask', () => {
    it('allows a manager', () => {
      expect(() =>
        TaskPermissionPolicy.assertCanCreateTask(manager),
      ).not.toThrow();
    });

    it('forbids a worker (403 FORBIDDEN_ROLE)', () => {
      try {
        TaskPermissionPolicy.assertCanCreateTask(worker);
      } catch (err) {
        expect((err as DomainError).code).toBe(ErrorCode.FORBIDDEN_ROLE);
        expect((err as DomainError).getStatus()).toBe(403);
        return;
      }
      throw new Error('Expected DomainError FORBIDDEN_ROLE');
    });
  });
});
