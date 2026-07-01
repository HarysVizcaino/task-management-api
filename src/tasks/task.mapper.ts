import { TaskStatus } from './enums/task-status.enum';
import { Task } from './entities/task.entity';

export interface TaskUserRef {
  id: string;
  name: string;
}

export interface TaskResponse {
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
