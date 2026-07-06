import { DomainError } from '../common/errors/domain-error';
import { ErrorCode } from '../common/errors/error-code.enum';
import { AssignmentNotification } from '../notifications/entities/assignment-notification.entity';
import { NotificationStatus } from '../notifications/enums/notification-status.enum';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/enums/user-role.enum';
import { Task } from './entities/task.entity';
import { TaskStatus } from './enums/task-status.enum';
import { TasksService } from './tasks.service';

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

const manager = makeUser({
  id: 'm1',
  name: 'Manager',
  email: 'manager@example.com',
  role: UserRole.MANAGER,
});
const worker = makeUser({
  id: 'w1',
  name: 'Worker',
  email: 'worker@example.com',
  role: UserRole.WORKER,
});
const otherWorker = makeUser({
  id: 'w2',
  name: 'Other Worker',
  email: 'other@example.com',
  role: UserRole.WORKER,
});

function makeTask(overrides: Partial<Task> = {}): Task {
  return Object.assign(new Task(), {
    id: 'task-1',
    title: 'Inspect roof',
    description: null,
    status: TaskStatus.UNASSIGNED,
    creatorId: manager.id,
    creator: manager,
    assigneeId: null,
    assignee: null,
    assignedAt: null,
    completedAt: null,
    version: 1,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    ...overrides,
  });
}

function makeNotification(
  overrides: Partial<AssignmentNotification> = {},
): AssignmentNotification {
  return Object.assign(new AssignmentNotification(), {
    id: 'notif-1',
    taskId: 'task-1',
    assigneeId: worker.id,
    recipientEmail: worker.email,
    status: NotificationStatus.PENDING,
    providerMessageId: null,
    failureReason: null,
    sentAt: null,
    ...overrides,
  });
}

async function expectDomainError(
  promise: Promise<unknown>,
  code: ErrorCode,
): Promise<void> {
  await expect(promise).rejects.toBeInstanceOf(DomainError);
  await promise.catch((err: DomainError) => {
    expect(err.code).toBe(code);
  });
}

function queryBuilderStub(rows: Task[], totalItems: number) {
  const qb = {
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn().mockResolvedValue([rows, totalItems]),
  };
  return qb;
}

describe('TasksService', () => {
  let tasksRepo: {
    findOneOrFail: jest.Mock;
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let taskEventsRepo: { find: jest.Mock };
  let notificationsRepo: { find: jest.Mock; findOne: jest.Mock };
  let usersService: { findById: jest.Mock };
  let txManager: { create: jest.Mock; save: jest.Mock; findOne: jest.Mock };
  let dataSource: { transaction: jest.Mock; getRepository: jest.Mock };
  let notificationService: { dispatch: jest.Mock };
  let service: TasksService;

  beforeEach(() => {
    tasksRepo = {
      findOneOrFail: jest.fn(),
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    taskEventsRepo = { find: jest.fn() };
    notificationsRepo = { find: jest.fn(), findOne: jest.fn() };
    usersService = { findById: jest.fn() };
    txManager = {
      create: jest.fn((_entity: unknown, plain: unknown) => plain),
      save: jest.fn((entity: unknown) => Promise.resolve(entity)),
      findOne: jest.fn(),
    };
    dataSource = {
      transaction: jest.fn((cb: (manager: unknown) => unknown) =>
        cb(txManager),
      ),
      getRepository: jest.fn(),
    };
    notificationService = { dispatch: jest.fn() };

    service = new TasksService(
      tasksRepo as never,
      taskEventsRepo as never,
      notificationsRepo as never,
      usersService as never,
      dataSource as never,
      notificationService as never,
    );
  });

  describe('create', () => {
    it('rejects a non-manager actor', async () => {
      await expectDomainError(
        service.create({ title: 'x' }, worker),
        ErrorCode.FORBIDDEN_ROLE,
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('persists an UNASSIGNED task and its CREATED event', async () => {
      txManager.save.mockImplementation((entity) =>
        Promise.resolve(Object.assign(entity, { id: 'task-1' })),
      );
      const withRelations = makeTask();
      tasksRepo.findOneOrFail.mockResolvedValue(withRelations);

      const result = await service.create(
        { title: 'Inspect roof', description: 'Front entrance' },
        manager,
      );

      expect(txManager.create).toHaveBeenCalledWith(
        Task,
        expect.objectContaining({
          title: 'Inspect roof',
          description: 'Front entrance',
          status: TaskStatus.UNASSIGNED,
          creatorId: manager.id,
        }),
      );
      expect(txManager.save).toHaveBeenCalledTimes(2);
      expect(result.id).toBe(withRelations.id);
      expect(result.status).toBe(TaskStatus.UNASSIGNED);
    });
  });

  describe('list', () => {
    it('forces a worker to their own scope regardless of the assigneeId filter', async () => {
      const qb = queryBuilderStub([], 0);
      tasksRepo.createQueryBuilder.mockReturnValue(qb);

      await service.list(
        { page: 1, limit: 20, sortBy: 'createdAt', sortOrder: 'desc' },
        worker,
      );

      expect(qb.andWhere).toHaveBeenCalledWith(
        'task.assigneeId = :assigneeId',
        {
          assigneeId: worker.id,
        },
      );
    });

    it('rejects a worker who filters by another assigneeId', async () => {
      await expectDomainError(
        service.list(
          {
            page: 1,
            limit: 20,
            sortBy: 'createdAt',
            sortOrder: 'desc',
            assigneeId: otherWorker.id,
          },
          worker,
        ),
        ErrorCode.FORBIDDEN_ROLE,
      );
    });

    it('returns paginated results for a manager without forcing a scope', async () => {
      const rows = [makeTask()];
      const qb = queryBuilderStub(rows, 1);
      tasksRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.list(
        { page: 2, limit: 10, sortBy: 'createdAt', sortOrder: 'asc' },
        manager,
      );

      expect(qb.andWhere).not.toHaveBeenCalledWith(
        expect.stringContaining('assigneeId'),
        expect.anything(),
      );
      expect(qb.skip).toHaveBeenCalledWith(10);
      expect(qb.take).toHaveBeenCalledWith(10);
      expect(result.data).toHaveLength(1);
      expect(result.meta).toEqual({
        page: 2,
        limit: 10,
        totalItems: 1,
        totalPages: 1,
      });
    });
  });

  describe('getMyQueue', () => {
    it('rejects a manager actor', async () => {
      await expectDomainError(
        service.getMyQueue({ page: 1, limit: 20 }, manager),
        ErrorCode.FORBIDDEN_ROLE,
      );
    });

    it('defaults to ASSIGNED/IN_PROGRESS when no status filter is given', async () => {
      const qb = queryBuilderStub([], 0);
      tasksRepo.createQueryBuilder.mockReturnValue(qb);

      await service.getMyQueue({ page: 1, limit: 20 }, worker);

      expect(qb.andWhere).toHaveBeenCalledWith(
        'task.status IN (:...statuses)',
        { statuses: [TaskStatus.ASSIGNED, TaskStatus.IN_PROGRESS] },
      );
    });

    it('honors an explicit status filter', async () => {
      const qb = queryBuilderStub([], 0);
      tasksRepo.createQueryBuilder.mockReturnValue(qb);

      await service.getMyQueue(
        { page: 1, limit: 20, status: TaskStatus.COMPLETED },
        worker,
      );

      expect(qb.andWhere).toHaveBeenCalledWith('task.status = :status', {
        status: TaskStatus.COMPLETED,
      });
    });
  });

  describe('getDetail', () => {
    it('rejects a malformed task id', async () => {
      await expectDomainError(
        service.getDetail('not-a-uuid', manager),
        ErrorCode.TASK_NOT_FOUND,
      );
      expect(tasksRepo.findOne).not.toHaveBeenCalled();
    });

    it('rejects when the task does not exist', async () => {
      tasksRepo.findOne.mockResolvedValue(null);

      await expectDomainError(
        service.getDetail('11111111-1111-1111-1111-111111111111', manager),
        ErrorCode.TASK_NOT_FOUND,
      );
    });

    it("hides another worker's task as not found", async () => {
      tasksRepo.findOne.mockResolvedValue(
        makeTask({ assigneeId: otherWorker.id, assignee: otherWorker }),
      );

      await expectDomainError(
        service.getDetail('11111111-1111-1111-1111-111111111111', worker),
        ErrorCode.TASK_NOT_FOUND,
      );
    });

    it('returns the task with its events and notifications', async () => {
      const task = makeTask({ assigneeId: worker.id, assignee: worker });
      tasksRepo.findOne.mockResolvedValue(task);
      taskEventsRepo.find.mockResolvedValue([]);
      notificationsRepo.find.mockResolvedValue([]);

      const result = await service.getDetail(
        '11111111-1111-1111-1111-111111111111',
        worker,
      );

      expect(result.id).toBe(task.id);
      expect(result.events).toEqual([]);
      expect(result.notifications).toEqual([]);
    });
  });

  describe('getEvents', () => {
    it('returns the mapped audit trail for a viewable task', async () => {
      const task = makeTask({ assigneeId: worker.id, assignee: worker });
      tasksRepo.findOne.mockResolvedValue(task);
      taskEventsRepo.find.mockResolvedValue([]);

      const result = await service.getEvents(
        '11111111-1111-1111-1111-111111111111',
        worker,
      );

      expect(result).toEqual([]);
      expect(taskEventsRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: { taskId: task.id } }),
      );
    });
  });

  describe('getNotifications', () => {
    it('rejects a non-manager actor', async () => {
      await expectDomainError(
        service.getNotifications(
          '11111111-1111-1111-1111-111111111111',
          worker,
        ),
        ErrorCode.FORBIDDEN_ROLE,
      );
    });

    it('rejects a malformed task id', async () => {
      await expectDomainError(
        service.getNotifications('not-a-uuid', manager),
        ErrorCode.TASK_NOT_FOUND,
      );
    });

    it('rejects when the task does not exist', async () => {
      tasksRepo.findOne.mockResolvedValue(null);

      await expectDomainError(
        service.getNotifications(
          '11111111-1111-1111-1111-111111111111',
          manager,
        ),
        ErrorCode.TASK_NOT_FOUND,
      );
    });

    it('returns the mapped notifications for the task', async () => {
      tasksRepo.findOne.mockResolvedValue(makeTask());
      notificationsRepo.find.mockResolvedValue([makeNotification()]);

      const result = await service.getNotifications(
        '11111111-1111-1111-1111-111111111111',
        manager,
      );

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('notif-1');
    });
  });

  describe('assign', () => {
    const taskId = '11111111-1111-1111-1111-111111111111';
    const dto = { assigneeId: worker.id, expectedVersion: 1 };

    it('rejects a malformed task id', async () => {
      await expectDomainError(
        service.assign('not-a-uuid', dto, manager),
        ErrorCode.TASK_NOT_FOUND,
      );
    });

    it('rejects a non-manager actor before touching the transaction', async () => {
      await expectDomainError(
        service.assign(taskId, dto, worker),
        ErrorCode.FORBIDDEN_ROLE,
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('rejects when the assignee does not exist or is inactive', async () => {
      usersService.findById.mockResolvedValue(null);

      await expectDomainError(
        service.assign(taskId, dto, manager),
        ErrorCode.USER_NOT_FOUND,
      );

      usersService.findById.mockResolvedValue(
        makeUser({ ...worker, isActive: false }),
      );

      await expectDomainError(
        service.assign(taskId, dto, manager),
        ErrorCode.USER_NOT_FOUND,
      );
    });

    it('rejects a stale expectedVersion with CONCURRENT_UPDATE', async () => {
      usersService.findById.mockResolvedValue(worker);
      txManager.findOne.mockResolvedValue(makeTask({ version: 2 }));

      await expectDomainError(
        service.assign(taskId, dto, manager),
        ErrorCode.CONCURRENT_UPDATE,
      );
    });

    it('assigns the task, records a PENDING notification, and dispatches the email', async () => {
      usersService.findById.mockResolvedValue(worker);
      const task = makeTask();
      txManager.findOne.mockResolvedValue(task);

      const withRelations = makeTask({
        status: TaskStatus.ASSIGNED,
        assigneeId: worker.id,
        assignee: worker,
      });
      tasksRepo.findOneOrFail.mockResolvedValue(withRelations);

      const savedNotification = makeNotification();
      dataSource.getRepository.mockReturnValue({
        findOneOrFail: jest.fn().mockResolvedValue(savedNotification),
      });

      const settled = makeNotification({ status: NotificationStatus.SENT });
      notificationService.dispatch.mockResolvedValue(settled);

      const result = await service.assign(taskId, dto, manager);

      expect(task.status).toBe(TaskStatus.ASSIGNED);
      expect(notificationService.dispatch).toHaveBeenCalledWith(
        savedNotification,
        expect.objectContaining({ to: worker.email, taskId: withRelations.id }),
      );
      expect(result.task.status).toBe(TaskStatus.ASSIGNED);
      expect(result.notification.status).toBe(NotificationStatus.SENT);
    });
  });

  describe('updateStatus', () => {
    const taskId = '11111111-1111-1111-1111-111111111111';

    it('rejects a malformed task id', async () => {
      await expectDomainError(
        service.updateStatus(
          'not-a-uuid',
          { status: TaskStatus.IN_PROGRESS, expectedVersion: 1 },
          worker,
        ),
        ErrorCode.TASK_NOT_FOUND,
      );
    });

    it('rejects a stale expectedVersion with CONCURRENT_UPDATE', async () => {
      txManager.findOne.mockResolvedValue(
        makeTask({
          status: TaskStatus.ASSIGNED,
          assigneeId: worker.id,
          version: 5,
        }),
      );

      await expectDomainError(
        service.updateStatus(
          taskId,
          { status: TaskStatus.IN_PROGRESS, expectedVersion: 1 },
          worker,
        ),
        ErrorCode.CONCURRENT_UPDATE,
      );
    });

    it('advances the status and returns the lightweight status response', async () => {
      txManager.findOne.mockResolvedValue(
        makeTask({
          status: TaskStatus.ASSIGNED,
          assigneeId: worker.id,
          version: 1,
        }),
      );

      const result = await service.updateStatus(
        taskId,
        { status: TaskStatus.IN_PROGRESS, expectedVersion: 1 },
        worker,
      );

      expect(result.status).toBe(TaskStatus.IN_PROGRESS);
      expect(result.id).toBe('task-1');
      expect(result.version).toBe(1);
    });
  });

  describe('reopen', () => {
    const taskId = '11111111-1111-1111-1111-111111111111';

    it('rejects a malformed task id', async () => {
      await expectDomainError(
        service.reopen(
          'not-a-uuid',
          { reason: 'because', expectedVersion: 1 },
          manager,
        ),
        ErrorCode.TASK_NOT_FOUND,
      );
    });

    it('rejects a stale expectedVersion with CONCURRENT_UPDATE', async () => {
      txManager.findOne.mockResolvedValue(
        makeTask({
          status: TaskStatus.COMPLETED,
          assigneeId: worker.id,
          version: 3,
        }),
      );

      await expectDomainError(
        service.reopen(
          taskId,
          { reason: 'because', expectedVersion: 1 },
          manager,
        ),
        ErrorCode.CONCURRENT_UPDATE,
      );
    });

    it('reopens a completed task back to ASSIGNED', async () => {
      txManager.findOne.mockResolvedValue(
        makeTask({
          status: TaskStatus.COMPLETED,
          assigneeId: worker.id,
          assignee: worker,
          completedAt: new Date(),
          version: 1,
        }),
      );
      tasksRepo.findOneOrFail.mockImplementation(() =>
        Promise.resolve(
          makeTask({
            status: TaskStatus.ASSIGNED,
            assigneeId: worker.id,
            assignee: worker,
            completedAt: null,
          }),
        ),
      );

      const result = await service.reopen(
        taskId,
        { reason: 'Report was incomplete', expectedVersion: 1 },
        manager,
      );

      expect(result.status).toBe(TaskStatus.ASSIGNED);
      expect(result.completedAt).toBeNull();
    });
  });

  describe('resendNotification', () => {
    const taskId = '11111111-1111-1111-1111-111111111111';
    const notificationId = '22222222-2222-2222-2222-222222222222';

    it('rejects a non-manager actor', async () => {
      await expectDomainError(
        service.resendNotification(taskId, notificationId, worker),
        ErrorCode.FORBIDDEN_ROLE,
      );
    });

    it('rejects malformed ids', async () => {
      await expectDomainError(
        service.resendNotification('not-a-uuid', notificationId, manager),
        ErrorCode.TASK_NOT_FOUND,
      );
      await expectDomainError(
        service.resendNotification(taskId, 'not-a-uuid', manager),
        ErrorCode.NOTIFICATION_NOT_FOUND,
      );
    });

    it('rejects when the task or the notification does not exist', async () => {
      tasksRepo.findOne.mockResolvedValue(null);
      await expectDomainError(
        service.resendNotification(taskId, notificationId, manager),
        ErrorCode.TASK_NOT_FOUND,
      );

      tasksRepo.findOne.mockResolvedValue(makeTask());
      notificationsRepo.findOne.mockResolvedValue(null);
      await expectDomainError(
        service.resendNotification(taskId, notificationId, manager),
        ErrorCode.NOTIFICATION_NOT_FOUND,
      );
    });

    it('rejects a notification that was already delivered', async () => {
      tasksRepo.findOne.mockResolvedValue(makeTask());
      notificationsRepo.findOne.mockResolvedValue(
        makeNotification({ status: NotificationStatus.SENT }),
      );

      await expectDomainError(
        service.resendNotification(taskId, notificationId, manager),
        ErrorCode.NOTIFICATION_ALREADY_SENT,
      );
    });

    it('rejects when the original assignee no longer exists', async () => {
      tasksRepo.findOne.mockResolvedValue(makeTask());
      notificationsRepo.findOne.mockResolvedValue(makeNotification());
      usersService.findById.mockResolvedValue(null);

      await expectDomainError(
        service.resendNotification(taskId, notificationId, manager),
        ErrorCode.USER_NOT_FOUND,
      );
    });

    it('surfaces a failed redelivery as EMAIL_DELIVERY_FAILED', async () => {
      tasksRepo.findOne.mockResolvedValue(makeTask());
      notificationsRepo.findOne.mockResolvedValue(makeNotification());
      usersService.findById.mockResolvedValue(worker);
      notificationService.dispatch.mockResolvedValue(
        makeNotification({ status: NotificationStatus.FAILED }),
      );

      await expectDomainError(
        service.resendNotification(taskId, notificationId, manager),
        ErrorCode.EMAIL_DELIVERY_FAILED,
      );
    });

    it('returns the SENT notification on a successful redelivery', async () => {
      tasksRepo.findOne.mockResolvedValue(makeTask());
      notificationsRepo.findOne.mockResolvedValue(makeNotification());
      usersService.findById.mockResolvedValue(worker);
      notificationService.dispatch.mockResolvedValue(
        makeNotification({ status: NotificationStatus.SENT }),
      );

      const result = await service.resendNotification(
        taskId,
        notificationId,
        manager,
      );

      expect(result.notification.status).toBe(NotificationStatus.SENT);
    });
  });
});
