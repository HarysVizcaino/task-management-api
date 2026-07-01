import { DomainError } from '../../common/errors/domain-error';
import { ErrorCode } from '../../common/errors/error-code.enum';
import { User } from '../../users/entities/user.entity';
import { UserRole } from '../../users/enums/user-role.enum';
import { TaskEventType } from '../enums/task-event-type.enum';
import { TaskStatus } from '../enums/task-status.enum';
import { Task } from './task.entity';

function user(id: string, role: UserRole): User {
  return Object.assign(new User(), { id, role, isActive: true });
}

function task(overrides: Partial<Task> = {}): Task {
  return Object.assign(new Task(), {
    id: 't1',
    status: TaskStatus.UNASSIGNED,
    assigneeId: null,
    assignedAt: null,
    completedAt: null,
    ...overrides,
  });
}

function expectDomainError(
  fn: () => unknown,
  code: ErrorCode,
  status: number,
): void {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(DomainError);
    expect((err as DomainError).code).toBe(code);
    expect((err as DomainError).getStatus()).toBe(status);
    return;
  }
  throw new Error(`Expected DomainError ${code}, but nothing was thrown`);
}

const manager = user('m1', UserRole.MANAGER);
const worker = user('w1', UserRole.WORKER);
const worker2 = user('w2', UserRole.WORKER);

describe('Task domain behavior', () => {
  describe('assignTo', () => {
    it('assigns an unassigned task and returns an ASSIGNED event', () => {
      const t = task();
      const event = t.assignTo(worker, manager);

      expect(t.status).toBe(TaskStatus.ASSIGNED);
      expect(t.assigneeId).toBe('w1');
      expect(t.assignedAt).toBeInstanceOf(Date);
      expect(event.type).toBe(TaskEventType.ASSIGNED);
      expect(event.toAssigneeId).toBe('w1');
    });

    it('reassigns an assigned task and returns a REASSIGNED event', () => {
      const t = task({ status: TaskStatus.ASSIGNED, assigneeId: 'w1' });
      const event = t.assignTo(worker2, manager);

      expect(t.assigneeId).toBe('w2');
      expect(event.type).toBe(TaskEventType.REASSIGNED);
      expect(event.fromAssigneeId).toBe('w1');
      expect(event.toAssigneeId).toBe('w2');
    });

    it('forbids a non-manager actor', () => {
      expectDomainError(
        () => task().assignTo(worker, worker),
        ErrorCode.FORBIDDEN_ROLE,
        403,
      );
    });

    it('rejects assigning to a non-worker', () => {
      expectDomainError(
        () => task().assignTo(manager, manager),
        ErrorCode.ASSIGNEE_MUST_BE_WORKER,
        409,
      );
    });

    it('rejects reassigning a completed task', () => {
      expectDomainError(
        () =>
          task({ status: TaskStatus.COMPLETED, assigneeId: 'w1' }).assignTo(
            worker2,
            manager,
          ),
        ErrorCode.TASK_ALREADY_COMPLETED,
        409,
      );
    });

    it('rejects reassigning an in-progress task', () => {
      expectDomainError(
        () =>
          task({ status: TaskStatus.IN_PROGRESS, assigneeId: 'w1' }).assignTo(
            worker2,
            manager,
          ),
        ErrorCode.TASK_IN_PROGRESS_CANNOT_BE_REASSIGNED,
        409,
      );
    });
  });

  describe('changeStatus', () => {
    it('advances ASSIGNED -> IN_PROGRESS (STATUS_CHANGED)', () => {
      const t = task({ status: TaskStatus.ASSIGNED, assigneeId: 'w1' });
      const event = t.changeStatus(TaskStatus.IN_PROGRESS, worker);

      expect(t.status).toBe(TaskStatus.IN_PROGRESS);
      expect(event.type).toBe(TaskEventType.STATUS_CHANGED);
    });

    it('completes IN_PROGRESS -> COMPLETED, sets completedAt (COMPLETED event)', () => {
      const t = task({ status: TaskStatus.IN_PROGRESS, assigneeId: 'w1' });
      const event = t.changeStatus(TaskStatus.COMPLETED, worker);

      expect(t.status).toBe(TaskStatus.COMPLETED);
      expect(t.completedAt).toBeInstanceOf(Date);
      expect(event.type).toBe(TaskEventType.COMPLETED);
    });

    it('forbids a worker who is not the assignee', () => {
      expectDomainError(
        () =>
          task({ status: TaskStatus.ASSIGNED, assigneeId: 'w1' }).changeStatus(
            TaskStatus.IN_PROGRESS,
            worker2,
          ),
        ErrorCode.FORBIDDEN_ROLE,
        403,
      );
    });

    it('forbids a manager from marking progress on a worker task', () => {
      expectDomainError(
        () =>
          task({ status: TaskStatus.ASSIGNED, assigneeId: 'w1' }).changeStatus(
            TaskStatus.IN_PROGRESS,
            manager,
          ),
        ErrorCode.FORBIDDEN_ROLE,
        403,
      );
    });

    it('rejects an invalid transition (ASSIGNED -> COMPLETED)', () => {
      expectDomainError(
        () =>
          task({ status: TaskStatus.ASSIGNED, assigneeId: 'w1' }).changeStatus(
            TaskStatus.COMPLETED,
            worker,
          ),
        ErrorCode.INVALID_STATUS_TRANSITION,
        409,
      );
    });
  });

  describe('reopen', () => {
    it('reopens a COMPLETED task, clears completedAt, returns REOPENED event with reason', () => {
      const t = task({
        status: TaskStatus.COMPLETED,
        assigneeId: 'w1',
        completedAt: new Date(),
      });
      const event = t.reopen(manager, 'Report was incomplete');

      expect(t.status).toBe(TaskStatus.ASSIGNED);
      expect(t.completedAt).toBeNull();
      expect(event.type).toBe(TaskEventType.REOPENED);
      expect(event.metadata).toEqual({ reason: 'Report was incomplete' });
    });

    it('forbids a worker from reopening', () => {
      expectDomainError(
        () =>
          task({ status: TaskStatus.COMPLETED, assigneeId: 'w1' }).reopen(
            worker,
            'because',
          ),
        ErrorCode.FORBIDDEN_ROLE,
        403,
      );
    });

    it('requires a non-empty reason', () => {
      expectDomainError(
        () =>
          task({ status: TaskStatus.COMPLETED, assigneeId: 'w1' }).reopen(
            manager,
            '   ',
          ),
        ErrorCode.REOPEN_REASON_REQUIRED,
        400,
      );
    });

    it('rejects reopening a task that is not in progress or completed', () => {
      expectDomainError(
        () =>
          task({ status: TaskStatus.ASSIGNED, assigneeId: 'w1' }).reopen(
            manager,
            'because',
          ),
        ErrorCode.NOTHING_TO_REOPEN,
        409,
      );
    });
  });
});
