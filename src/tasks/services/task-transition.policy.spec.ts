import { DomainError } from '../../common/errors/domain-error';
import { ErrorCode } from '../../common/errors/error-code.enum';
import { TaskStatus } from '../enums/task-status.enum';
import { TaskTransitionPolicy } from './task-transition.policy';

function expectDomainError(fn: () => unknown, code: ErrorCode): void {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(DomainError);
    expect((err as DomainError).code).toBe(code);
    return;
  }
  throw new Error(`Expected DomainError ${code}, but nothing was thrown`);
}

describe('TaskTransitionPolicy', () => {
  describe('assertCanMove (worker advances)', () => {
    it('allows ASSIGNED -> IN_PROGRESS', () => {
      expect(() =>
        TaskTransitionPolicy.assertCanMove(
          TaskStatus.ASSIGNED,
          TaskStatus.IN_PROGRESS,
        ),
      ).not.toThrow();
    });

    it('allows IN_PROGRESS -> COMPLETED', () => {
      expect(() =>
        TaskTransitionPolicy.assertCanMove(
          TaskStatus.IN_PROGRESS,
          TaskStatus.COMPLETED,
        ),
      ).not.toThrow();
    });

    it.each([
      [TaskStatus.ASSIGNED, TaskStatus.COMPLETED],
      [TaskStatus.UNASSIGNED, TaskStatus.IN_PROGRESS],
      [TaskStatus.UNASSIGNED, TaskStatus.COMPLETED],
      [TaskStatus.COMPLETED, TaskStatus.IN_PROGRESS],
      [TaskStatus.IN_PROGRESS, TaskStatus.ASSIGNED],
    ])('rejects %s -> %s', (from, to) => {
      expectDomainError(
        () => TaskTransitionPolicy.assertCanMove(from, to),
        ErrorCode.INVALID_STATUS_TRANSITION,
      );
    });
  });

  describe('assertCanReopen', () => {
    it.each([TaskStatus.IN_PROGRESS, TaskStatus.COMPLETED])(
      'allows reopen from %s',
      (from) => {
        expect(() => TaskTransitionPolicy.assertCanReopen(from)).not.toThrow();
      },
    );

    it.each([TaskStatus.UNASSIGNED, TaskStatus.ASSIGNED])(
      'rejects reopen from %s',
      (from) => {
        expectDomainError(
          () => TaskTransitionPolicy.assertCanReopen(from),
          ErrorCode.NOTHING_TO_REOPEN,
        );
      },
    );
  });
});
