import { AssignmentNotification } from '../notifications/entities/assignment-notification.entity';
import { NotificationStatus } from '../notifications/enums/notification-status.enum';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/enums/user-role.enum';
import { TaskEvent } from './entities/task-event.entity';
import { Task } from './entities/task.entity';
import { TaskEventType } from './enums/task-event-type.enum';
import { TaskStatus } from './enums/task-status.enum';
import {
  toEventResponse,
  toTaskDetailResponse,
  toTaskResponse,
} from './task.mapper';

function makeUser(overrides: Partial<User> = {}): User {
  return Object.assign(new User(), {
    id: 'u1',
    name: 'User',
    email: 'user@example.com',
    role: UserRole.WORKER,
    isActive: true,
    ...overrides,
  });
}

const manager = makeUser({ id: 'm1', name: 'Manager', role: UserRole.MANAGER });
const worker = makeUser({
  id: 'w1',
  name: 'Worker',
  email: 'worker@example.com',
});

function makeTask(overrides: Partial<Task> = {}): Task {
  return Object.assign(new Task(), {
    id: 'task-1',
    title: 'Inspect roof',
    description: null,
    status: TaskStatus.UNASSIGNED,
    creator: manager,
    assignee: null,
    assignedAt: null,
    completedAt: null,
    version: 1,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    ...overrides,
  });
}

function makeEvent(overrides: Partial<TaskEvent> = {}): TaskEvent {
  return Object.assign(new TaskEvent(), {
    id: 'event-1',
    type: TaskEventType.CREATED,
    actor: manager,
    fromStatus: null,
    toStatus: null,
    fromAssigneeId: null,
    toAssigneeId: null,
    metadata: null,
    createdAt: new Date('2026-01-01'),
    ...overrides,
  });
}

describe('toTaskResponse', () => {
  it('maps a task without an assignee', () => {
    const response = toTaskResponse(makeTask());

    expect(response.assignee).toBeNull();
    expect(response.creator).toEqual({ id: manager.id, name: manager.name });
  });

  it('maps a task with an assignee', () => {
    const response = toTaskResponse(
      makeTask({ status: TaskStatus.ASSIGNED, assignee: worker }),
    );

    expect(response.assignee).toEqual({ id: worker.id, name: worker.name });
  });
});

describe('toEventResponse', () => {
  it('omits optional fields the event does not carry', () => {
    const response = toEventResponse(makeEvent());

    expect(response).toEqual({
      id: 'event-1',
      type: TaskEventType.CREATED,
      actor: { id: manager.id, name: manager.name },
      createdAt: new Date('2026-01-01'),
    });
    expect(response).not.toHaveProperty('fromStatus');
    expect(response).not.toHaveProperty('toStatus');
    expect(response).not.toHaveProperty('fromAssigneeId');
    expect(response).not.toHaveProperty('toAssigneeId');
    expect(response).not.toHaveProperty('metadata');
  });

  it('includes a status transition', () => {
    const response = toEventResponse(
      makeEvent({
        type: TaskEventType.STATUS_CHANGED,
        fromStatus: TaskStatus.ASSIGNED,
        toStatus: TaskStatus.IN_PROGRESS,
      }),
    );

    expect(response.fromStatus).toBe(TaskStatus.ASSIGNED);
    expect(response.toStatus).toBe(TaskStatus.IN_PROGRESS);
  });

  it('includes a reassignment', () => {
    const response = toEventResponse(
      makeEvent({
        type: TaskEventType.REASSIGNED,
        fromAssigneeId: 'w1',
        toAssigneeId: 'w2',
      }),
    );

    expect(response.fromAssigneeId).toBe('w1');
    expect(response.toAssigneeId).toBe('w2');
  });

  it('includes metadata (e.g. a reopen reason)', () => {
    const response = toEventResponse(
      makeEvent({
        type: TaskEventType.REOPENED,
        metadata: { reason: 'Report was incomplete' },
      }),
    );

    expect(response.metadata).toEqual({ reason: 'Report was incomplete' });
  });
});

describe('toTaskDetailResponse', () => {
  it('maps the task, its events, and its notifications', () => {
    const task = makeTask({ status: TaskStatus.ASSIGNED, assignee: worker });
    const event = makeEvent();
    const notification = Object.assign(new AssignmentNotification(), {
      id: 'notif-1',
      status: NotificationStatus.SENT,
      recipientEmail: worker.email,
      sentAt: new Date('2026-01-01'),
      providerMessageId: 'msg-1',
      failureReason: null,
    });

    const response = toTaskDetailResponse(task, [event], [notification]);

    expect(response.assignee).toEqual({
      id: worker.id,
      name: worker.name,
      email: worker.email,
    });
    expect(response.events).toHaveLength(1);
    expect(response.events[0].id).toBe('event-1');
    expect(response.notifications).toHaveLength(1);
    expect(response.notifications[0].id).toBe('notif-1');
  });

  it('maps an unassigned task with no events or notifications', () => {
    const response = toTaskDetailResponse(makeTask(), [], []);

    expect(response.assignee).toBeNull();
    expect(response.events).toEqual([]);
    expect(response.notifications).toEqual([]);
  });
});
