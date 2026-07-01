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
import { MyQueueQueryDto } from './dto/my-queue-query.dto';
import { ReopenTaskDto } from './dto/reopen-task.dto';
import { UpdateTaskStatusDto } from './dto/update-task-status.dto';
import { Task } from './entities/task.entity';
import { TaskEvent } from './entities/task-event.entity';
import { TaskStatus } from './enums/task-status.enum';
import { TaskPermissionPolicy } from './services/task-permission.policy';
import {
  EventResponse,
  TaskDetailResponse,
  TaskResponse,
  toEventResponse,
  toTaskDetailResponse,
  toTaskResponse,
} from './task.mapper';
import { UUID_FORMAT } from '../common/validation/uuid.constant';

const MAX_DETAIL_EVENTS = 50;
const MAX_DETAIL_NOTIFICATIONS = 20;

@Injectable()
export class TasksService {
  constructor(
    @InjectRepository(Task) private readonly tasks: Repository<Task>,
    @InjectRepository(TaskEvent)
    private readonly taskEvents: Repository<TaskEvent>,
    @InjectRepository(AssignmentNotification)
    private readonly notifications: Repository<AssignmentNotification>,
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

  async getMyQueue(
    query: MyQueueQueryDto,
    actor: User,
  ): Promise<PaginatedResponse<TaskResponse>> {
    if (actor.isManager()) {
      throw DomainError.forbidden('Managers use GET /tasks to list every task');
    }

    const qb = this.tasks
      .createQueryBuilder('task')
      .leftJoinAndSelect('task.creator', 'creator')
      .leftJoinAndSelect('task.assignee', 'assignee')
      .where('task.assigneeId = :assigneeId', { assigneeId: actor.id });

    if (query.status) {
      qb.andWhere('task.status = :status', { status: query.status });
    } else {
      qb.andWhere('task.status IN (:...statuses)', {
        statuses: [TaskStatus.ASSIGNED, TaskStatus.IN_PROGRESS],
      });
    }

    qb.orderBy('task.assignedAt', 'DESC')
      .skip((query.page - 1) * query.limit)
      .take(query.limit);

    const [rows, totalItems] = await qb.getManyAndCount();

    return {
      data: rows.map(toTaskResponse),
      meta: buildPaginationMeta(query.page, query.limit, totalItems),
    };
  }

  async getDetail(taskId: string, actor: User): Promise<TaskDetailResponse> {
    const task = await this.loadViewableTask(taskId, actor);

    const events = await this.taskEvents.find({
      where: { taskId: task.id },
      relations: { actor: true },
      order: { createdAt: 'ASC' },
      take: MAX_DETAIL_EVENTS,
    });

    const notifications = await this.notifications.find({
      where: { taskId: task.id },
      order: { createdAt: 'DESC' },
      take: MAX_DETAIL_NOTIFICATIONS,
    });

    return toTaskDetailResponse(task, events, notifications);
  }

  async getEvents(taskId: string, actor: User): Promise<EventResponse[]> {
    const task = await this.loadViewableTask(taskId, actor);

    const events = await this.taskEvents.find({
      where: { taskId: task.id },
      relations: { actor: true },
      order: { createdAt: 'ASC' },
    });

    return events.map(toEventResponse);
  }

  async getNotifications(
    taskId: string,
    actor: User,
  ): Promise<NotificationResponse[]> {
    TaskPermissionPolicy.assertCanListAllTasks(actor);

    if (!UUID_FORMAT.test(taskId)) {
      throw DomainError.notFound(ErrorCode.TASK_NOT_FOUND, 'Task not found');
    }

    const task = await this.tasks.findOne({ where: { id: taskId } });
    if (!task) {
      throw DomainError.notFound(ErrorCode.TASK_NOT_FOUND, 'Task not found');
    }

    const notifications = await this.notifications.find({
      where: { taskId: task.id },
      order: { createdAt: 'DESC' },
    });

    return notifications.map(toNotificationResponse);
  }

  private async loadViewableTask(taskId: string, actor: User): Promise<Task> {
    if (!UUID_FORMAT.test(taskId)) {
      throw DomainError.notFound(ErrorCode.TASK_NOT_FOUND, 'Task not found');
    }

    const task = await this.tasks.findOne({
      where: { id: taskId },
      relations: { creator: true, assignee: true },
    });
    if (!task) {
      throw DomainError.notFound(ErrorCode.TASK_NOT_FOUND, 'Task not found');
    }

    TaskPermissionPolicy.assertCanViewTask(actor, task);
    return task;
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

  async resendNotification(
    taskId: string,
    notificationId: string,
    actor: User,
  ): Promise<{ notification: NotificationResponse }> {
    TaskPermissionPolicy.assertCanListAllTasks(actor);

    if (!UUID_FORMAT.test(taskId)) {
      throw DomainError.notFound(ErrorCode.TASK_NOT_FOUND, 'Task not found');
    }
    if (!UUID_FORMAT.test(notificationId)) {
      throw DomainError.notFound(
        ErrorCode.NOTIFICATION_NOT_FOUND,
        'Notification not found',
      );
    }

    const task = await this.tasks.findOne({ where: { id: taskId } });
    if (!task) {
      throw DomainError.notFound(ErrorCode.TASK_NOT_FOUND, 'Task not found');
    }

    const notification = await this.notifications.findOne({
      where: { id: notificationId, taskId },
    });
    if (!notification) {
      throw DomainError.notFound(
        ErrorCode.NOTIFICATION_NOT_FOUND,
        'Notification not found',
      );
    }

    if (notification.status === NotificationStatus.SENT) {
      throw DomainError.conflict(
        ErrorCode.NOTIFICATION_ALREADY_SENT,
        'Notification was already delivered',
      );
    }

    const assignee = await this.users.findById(notification.assigneeId);
    if (!assignee) {
      throw DomainError.notFound(ErrorCode.USER_NOT_FOUND, 'User not found');
    }

    const settled = await this.notificationService.dispatch(notification, {
      to: notification.recipientEmail,
      assigneeName: assignee.name,
      taskId: task.id,
      taskTitle: task.title,
      assignedByName: actor.name,
    });

    if (settled.status === NotificationStatus.FAILED) {
      throw DomainError.badGateway(
        ErrorCode.EMAIL_DELIVERY_FAILED,
        'Notification delivery failed; the failure was recorded',
      );
    }

    return { notification: toNotificationResponse(settled) };
  }
}

export interface TaskStatusResponse {
  id: string;
  status: TaskStatus;
  version: number;
  updatedAt: Date;
}
