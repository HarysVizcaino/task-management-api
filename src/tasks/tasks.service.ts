import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  OptimisticLockVersionMismatchError,
  Repository,
} from 'typeorm';
import { DomainError } from '../common/errors/domain-error';
import { ErrorCode } from '../common/errors/error-code.enum';
import {
  buildPaginationMeta,
  PaginatedResponse,
} from '../common/pagination/paginated-response';
import { AssignmentNotification } from '../notifications/entities/assignment-notification.entity';
import { NotificationStatus } from '../notifications/enums/notification-status.enum';
import {
  NotificationResponse,
  toNotificationResponse,
} from '../notifications/notification.mapper';
import { NotificationService } from '../notifications/services/notification.service';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { AssignTaskDto } from './dto/assign-task.dto';
import { CreateTaskDto } from './dto/create-task.dto';
import { ListTasksQueryDto } from './dto/list-tasks-query.dto';
import { ReopenTaskDto } from './dto/reopen-task.dto';
import { UpdateTaskStatusDto } from './dto/update-task-status.dto';
import { Task } from './entities/task.entity';
import { TaskEvent } from './entities/task-event.entity';
import { TaskStatus } from './enums/task-status.enum';
import { TaskPermissionPolicy } from './services/task-permission.policy';
import { TaskResponse, toTaskResponse } from './task.mapper';
import { UUID_FORMAT } from '../common/validation/uuid.constant';

@Injectable()
export class TasksService {
  constructor(
    @InjectRepository(Task) private readonly tasks: Repository<Task>,
    private readonly users: UsersService,
    private readonly dataSource: DataSource,
    private readonly notificationService: NotificationService,
  ) {}

  async create(dto: CreateTaskDto, actor: User): Promise<TaskResponse> {
    TaskPermissionPolicy.assertCanCreateTask(actor);

    const task = await this.dataSource.transaction(async (manager) => {
      const created = manager.create(Task, {
        title: dto.title,
        description: dto.description ?? null,
        status: TaskStatus.UNASSIGNED,
        creatorId: actor.id,
        assigneeId: null,
        assignedAt: null,
        completedAt: null,
      });
      const saved = await manager.save(created);
      await manager.save(TaskEvent.created(saved, actor));
      return saved;
    });

    const withRelations = await this.tasks.findOneOrFail({
      where: { id: task.id },
      relations: { creator: true, assignee: true },
    });
    return toTaskResponse(withRelations);
  }

  async list(
    query: ListTasksQueryDto,
    actor: User,
  ): Promise<PaginatedResponse<TaskResponse>> {
    let assigneeId = query.assigneeId;

    if (!actor.isManager()) {
      if (assigneeId && assigneeId !== actor.id) {
        throw DomainError.forbidden('Workers can only list their own tasks');
      }
      assigneeId = actor.id;
    }

    const qb = this.tasks
      .createQueryBuilder('task')
      .leftJoinAndSelect('task.creator', 'creator')
      .leftJoinAndSelect('task.assignee', 'assignee');

    if (query.status) {
      qb.andWhere('task.status = :status', { status: query.status });
    }
    if (assigneeId) {
      qb.andWhere('task.assigneeId = :assigneeId', { assigneeId });
    }
    if (query.creatorId) {
      qb.andWhere('task.creatorId = :creatorId', {
        creatorId: query.creatorId,
      });
    }

    qb.orderBy(
      `task.${query.sortBy}`,
      query.sortOrder === 'asc' ? 'ASC' : 'DESC',
    )
      .skip((query.page - 1) * query.limit)
      .take(query.limit);

    const [rows, totalItems] = await qb.getManyAndCount();

    return {
      data: rows.map(toTaskResponse),
      meta: buildPaginationMeta(query.page, query.limit, totalItems),
    };
  }

  async assign(
    taskId: string,
    dto: AssignTaskDto,
    actor: User,
  ): Promise<{ task: TaskResponse; notification: NotificationResponse }> {
    if (!UUID_FORMAT.test(taskId)) {
      throw DomainError.notFound(ErrorCode.TASK_NOT_FOUND, 'Task not found');
    }

    TaskPermissionPolicy.assertCanAssign(actor);

    const assignee = await this.users.findById(dto.assigneeId);
    if (!assignee || !assignee.isActive) {
      throw DomainError.notFound(ErrorCode.USER_NOT_FOUND, 'User not found');
    }

    const { taskId: savedId, notificationId } =
      await this.dataSource.transaction(async (manager) => {
        const task = await manager.findOne(Task, { where: { id: taskId } });
        if (!task) {
          throw DomainError.notFound(
            ErrorCode.TASK_NOT_FOUND,
            'Task not found',
          );
        }

        if (task.version !== dto.expectedVersion) {
          throw DomainError.conflict(
            ErrorCode.CONCURRENT_UPDATE,
            'Task was modified by another request; reload and retry',
          );
        }

        const event = task.assignTo(assignee, actor);

        try {
          await manager.save(task);
        } catch (error) {
          if (error instanceof OptimisticLockVersionMismatchError) {
            throw DomainError.conflict(
              ErrorCode.CONCURRENT_UPDATE,
              'Task was modified by another request; reload and retry',
            );
          }
          throw error;
        }
        await manager.save(event);

        const notification = await manager.save(
          manager.create(AssignmentNotification, {
            taskId: task.id,
            assigneeId: assignee.id,
            recipientEmail: assignee.email,
            status: NotificationStatus.PENDING,
          }),
        );

        return { taskId: task.id, notificationId: notification.id };
      });

    const withRelations = await this.tasks.findOneOrFail({
      where: { id: savedId },
      relations: { creator: true, assignee: true },
    });

    const notification = await this.dataSource
      .getRepository(AssignmentNotification)
      .findOneOrFail({ where: { id: notificationId } });

    const settled = await this.notificationService.dispatch(notification, {
      to: assignee.email,
      assigneeName: assignee.name,
      taskId: savedId,
      taskTitle: withRelations.title,
      assignedByName: actor.name,
    });

    return {
      task: toTaskResponse(withRelations),
      notification: toNotificationResponse(settled),
    };
  }

  async updateStatus(
    taskId: string,
    dto: UpdateTaskStatusDto,
    actor: User,
  ): Promise<TaskStatusResponse> {
    if (!UUID_FORMAT.test(taskId)) {
      throw DomainError.notFound(ErrorCode.TASK_NOT_FOUND, 'Task not found');
    }

    return this.dataSource.transaction(async (manager) => {
      const task = await manager.findOne(Task, { where: { id: taskId } });
      if (!task) {
        throw DomainError.notFound(ErrorCode.TASK_NOT_FOUND, 'Task not found');
      }

      if (task.version !== dto.expectedVersion) {
        throw DomainError.conflict(
          ErrorCode.CONCURRENT_UPDATE,
          'Task was modified by another request; reload and retry',
        );
      }

      const event = task.changeStatus(dto.status, actor);

      try {
        await manager.save(task);
      } catch (error) {
        if (error instanceof OptimisticLockVersionMismatchError) {
          throw DomainError.conflict(
            ErrorCode.CONCURRENT_UPDATE,
            'Task was modified by another request; reload and retry',
          );
        }
        throw error;
      }
      await manager.save(event);

      return {
        id: task.id,
        status: task.status,
        version: task.version,
        updatedAt: task.updatedAt,
      };
    });
  }

  async reopen(
    taskId: string,
    dto: ReopenTaskDto,
    actor: User,
  ): Promise<TaskResponse> {
    if (!UUID_FORMAT.test(taskId)) {
      throw DomainError.notFound(ErrorCode.TASK_NOT_FOUND, 'Task not found');
    }

    const savedId = await this.dataSource.transaction(async (manager) => {
      const task = await manager.findOne(Task, { where: { id: taskId } });
      if (!task) {
        throw DomainError.notFound(ErrorCode.TASK_NOT_FOUND, 'Task not found');
      }

      if (task.version !== dto.expectedVersion) {
        throw DomainError.conflict(
          ErrorCode.CONCURRENT_UPDATE,
          'Task was modified by another request; reload and retry',
        );
      }

      const event = task.reopen(actor, dto.reason);

      try {
        await manager.save(task);
      } catch (error) {
        if (error instanceof OptimisticLockVersionMismatchError) {
          throw DomainError.conflict(
            ErrorCode.CONCURRENT_UPDATE,
            'Task was modified by another request; reload and retry',
          );
        }
        throw error;
      }
      await manager.save(event);

      return task.id;
    });

    const withRelations = await this.tasks.findOneOrFail({
      where: { id: savedId },
      relations: { creator: true, assignee: true },
    });
    return toTaskResponse(withRelations);
  }
}

export interface TaskStatusResponse {
  id: string;
  status: TaskStatus;
  version: number;
  updatedAt: Date;
}
