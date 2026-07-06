import {
  NotificationResponse,
  toNotificationResponse,
} from '../notifications/notification.mapper';
import { AssignmentNotification } from '../notifications/entities/assignment-notification.entity';
import { TaskStatus } from './enums/task-status.enum';
import { Task } from './entities/task.entity';
import { TaskEvent } from './entities/task-event.entity';
import { TaskEventType } from './enums/task-event-type.enum';

export class TaskUserRef {
  id: string;
  name: string;
}

export class TaskResponse {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  creator: TaskUserRef;
  assignee: TaskUserRef | null;
  assignedAt: Date | null;
  completedAt: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export function toTaskResponse(task: Task): TaskResponse {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    status: task.status,
    creator: { id: task.creator.id, name: task.creator.name },
    assignee: task.assignee
      ? { id: task.assignee.id, name: task.assignee.name }
      : null,
    assignedAt: task.assignedAt,
    completedAt: task.completedAt,
    version: task.version,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}

export class TaskAssigneeDetail {
  id: string;
  name: string;
  email: string;
}

export class EventResponse {
  id: string;
  type: TaskEventType;
  actor: TaskUserRef;
  fromStatus?: TaskStatus;
  toStatus?: TaskStatus;
  fromAssigneeId?: string;
  toAssigneeId?: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

export class TaskDetailResponse {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  creator: TaskUserRef;
  assignee: TaskAssigneeDetail | null;
  assignedAt: Date | null;
  completedAt: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  events: EventResponse[];
  notifications: NotificationResponse[];
}

export function toEventResponse(event: TaskEvent): EventResponse {
  const response: EventResponse = {
    id: event.id,
    type: event.type,
    actor: { id: event.actor.id, name: event.actor.name },
    createdAt: event.createdAt,
  };

  if (event.fromStatus) {
    response.fromStatus = event.fromStatus;
  }
  if (event.toStatus) {
    response.toStatus = event.toStatus;
  }
  if (event.fromAssigneeId) {
    response.fromAssigneeId = event.fromAssigneeId;
  }
  if (event.toAssigneeId) {
    response.toAssigneeId = event.toAssigneeId;
  }
  if (event.metadata) {
    response.metadata = event.metadata;
  }

  return response;
}

export class TaskStatusResponse {
  id: string;
  status: TaskStatus;
  version: number;
  updatedAt: Date;
}

export class AssignTaskResponse {
  task: TaskResponse;
  notification: NotificationResponse;
}

export class ResendNotificationResponse {
  notification: NotificationResponse;
}

export function toTaskDetailResponse(
  task: Task,
  events: TaskEvent[],
  notifications: AssignmentNotification[],
): TaskDetailResponse {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    status: task.status,
    creator: { id: task.creator.id, name: task.creator.name },
    assignee: task.assignee
      ? {
          id: task.assignee.id,
          name: task.assignee.name,
          email: task.assignee.email,
        }
      : null,
    assignedAt: task.assignedAt,
    completedAt: task.completedAt,
    version: task.version,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    events: events.map(toEventResponse),
    notifications: notifications.map(toNotificationResponse),
  };
}
