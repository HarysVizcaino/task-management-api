import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { AppModule } from './../src/app.module';
import { ErrorCode } from './../src/common/errors/error-code.enum';
import { HttpExceptionFilter } from './../src/common/errors/http-exception.filter';
import { AssignmentNotification } from './../src/notifications/entities/assignment-notification.entity';
import { NotificationStatus } from './../src/notifications/enums/notification-status.enum';
import { EMAIL_SENDER } from './../src/notifications/services/email-sender.interface';
import { InMemoryEmailSender } from './../src/notifications/services/in-memory-email-sender.service';
import { TaskEvent } from './../src/tasks/entities/task-event.entity';
import { Task } from './../src/tasks/entities/task.entity';
import { TaskEventType } from './../src/tasks/enums/task-event-type.enum';
import { TaskStatus } from './../src/tasks/enums/task-status.enum';
import { TasksService } from './../src/tasks/tasks.service';
import { User } from './../src/users/entities/user.entity';
import { UserRole } from './../src/users/enums/user-role.enum';

const MANAGER_ID = '11111111-1111-1111-1111-111111111111';
const WORKER_ID = '22222222-2222-2222-2222-222222222222';
const WORKER_2_ID = '33333333-3333-3333-3333-333333333333';

describe('Tasks (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let emailSender: InMemoryEmailSender;
  let workerTaskId: string;
  const createdTaskIds: string[] = [];

  const createTask = async (title: string): Promise<string> => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/tasks')
      .set('X-User-Id', MANAGER_ID)
      .send({ title })
      .expect(201);
    createdTaskIds.push(res.body.id);
    return res.body.id;
  };

  beforeAll(async () => {
    emailSender = new InMemoryEmailSender();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(EMAIL_SENDER)
      .useValue(emailSender)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['health', 'health/ready'] });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    dataSource = app.get(DataSource);

    await dataSource.getRepository(User).upsert(
      [
        {
          id: MANAGER_ID,
          name: 'Maya Manager',
          email: 'maya.manager@example.com',
          role: UserRole.MANAGER,
          isActive: true,
        },
        {
          id: WORKER_ID,
          name: 'Noah Worker',
          email: 'noah.worker@example.com',
          role: UserRole.WORKER,
          isActive: true,
        },
        {
          id: WORKER_2_ID,
          name: 'Willa Worker',
          email: 'willa.worker@example.com',
          role: UserRole.WORKER,
          isActive: true,
        },
      ],
      ['id'],
    );

    const seededTask = await dataSource.getRepository(Task).save(
      dataSource.getRepository(Task).create({
        title: 'Seeded worker task',
        description: null,
        status: TaskStatus.ASSIGNED,
        creatorId: MANAGER_ID,
        assigneeId: WORKER_ID,
        assignedAt: new Date(),
      }),
    );
    workerTaskId = seededTask.id;
  });

  afterAll(async () => {
    const allTaskIds = [workerTaskId, ...createdTaskIds];
    await dataSource
      .getRepository(AssignmentNotification)
      .delete({ taskId: In(allTaskIds) });
    await dataSource
      .getRepository(TaskEvent)
      .delete({ taskId: In(allTaskIds) });
    await dataSource.getRepository(Task).delete({ id: In(allTaskIds) });
    await app.close();
  });

  it('manager creates a task -> 201, UNASSIGNED, has version', () => {
    return request(app.getHttpServer())
      .post('/api/v1/tasks')
      .set('X-User-Id', MANAGER_ID)
      .send({ title: 'Review roof measurement order' })
      .expect(201)
      .expect((res) => {
        expect(res.body.status).toBe('UNASSIGNED');
        expect(res.body.assignee).toBeNull();
        expect(res.body.creator.id).toBe(MANAGER_ID);
        expect(res.body.version).toBeDefined();
        expect(res.body.id).toBeDefined();
      });
  });

  it('worker cannot create a task -> 403 FORBIDDEN_ROLE', () => {
    return request(app.getHttpServer())
      .post('/api/v1/tasks')
      .set('X-User-Id', WORKER_ID)
      .send({ title: 'Should not be allowed' })
      .expect(403)
      .expect((res) => {
        expect(res.body.error.code).toBe('FORBIDDEN_ROLE');
      });
  });

  it('rejects an invalid payload -> 400', () => {
    return request(app.getHttpServer())
      .post('/api/v1/tasks')
      .set('X-User-Id', MANAGER_ID)
      .send({ title: 'ab' })
      .expect(400);
  });

  it('manager lists tasks -> 200 with data and meta', () => {
    return request(app.getHttpServer())
      .get('/api/v1/tasks')
      .set('X-User-Id', MANAGER_ID)
      .expect(200)
      .expect((res) => {
        expect(Array.isArray(res.body.data)).toBe(true);
        expect(res.body.meta).toMatchObject({
          page: 1,
          limit: 20,
        });
        expect(typeof res.body.meta.totalItems).toBe('number');
        expect(typeof res.body.meta.totalPages).toBe('number');
      });
  });

  it('worker list is scoped to their own tasks only', () => {
    return request(app.getHttpServer())
      .get('/api/v1/tasks')
      .set('X-User-Id', WORKER_ID)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.length).toBeGreaterThan(0);
        for (const task of res.body.data) {
          expect(task.assignee?.id).toBe(WORKER_ID);
        }
      });
  });

  it("worker filtering by another's assigneeId -> 403 FORBIDDEN_ROLE", () => {
    return request(app.getHttpServer())
      .get('/api/v1/tasks')
      .query({ assigneeId: MANAGER_ID })
      .set('X-User-Id', WORKER_ID)
      .expect(403)
      .expect((res) => {
        expect(res.body.error.code).toBe('FORBIDDEN_ROLE');
      });
  });

  it('manager assigns an UNASSIGNED task to a worker -> 200 ASSIGNED + notification SENT', async () => {
    const taskId = await createTask('Assignable task');
    emailSender.failNext = false;
    const before = emailSender.sent.length;

    const res = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/assignment`)
      .set('X-User-Id', MANAGER_ID)
      .send({ assigneeId: WORKER_ID, expectedVersion: 1 })
      .expect(200);

    expect(res.body.task.status).toBe('ASSIGNED');
    expect(res.body.task.assignee.id).toBe(WORKER_ID);
    expect(res.body.task.version).toBe(2);

    expect(res.body.notification.status).toBe('SENT');
    expect(res.body.notification.recipientEmail).toBe(
      'noah.worker@example.com',
    );
    expect(res.body.notification.providerMessageId).toBeDefined();
    expect(res.body.notification.sentAt).toBeDefined();

    expect(emailSender.sent.length).toBe(before + 1);
    expect(emailSender.sent[emailSender.sent.length - 1].to).toBe(
      'noah.worker@example.com',
    );

    const events = await dataSource.getRepository(TaskEvent).find({
      where: { taskId, type: TaskEventType.ASSIGNED },
    });
    expect(events.length).toBe(1);
    expect(events[0].toAssigneeId).toBe(WORKER_ID);
  });

  it('email failure -> assignment still 200 ASSIGNED with notification FAILED (not 502)', async () => {
    const taskId = await createTask('Email fails on assign');
    emailSender.failNext = true;

    const res = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/assignment`)
      .set('X-User-Id', MANAGER_ID)
      .send({ assigneeId: WORKER_ID, expectedVersion: 1 })
      .expect(200);

    expect(res.body.task.status).toBe('ASSIGNED');
    expect(res.body.notification.status).toBe('FAILED');
    expect(res.body.notification.failureReason).toBeDefined();

    const persisted = await dataSource
      .getRepository(AssignmentNotification)
      .find({ where: { taskId } });
    expect(persisted.length).toBe(1);
    expect(persisted[0].status).toBe(NotificationStatus.FAILED);
    expect(persisted[0].failureReason).toBeTruthy();
  });

  it('worker cannot assign -> 403 FORBIDDEN_ROLE', async () => {
    const taskId = await createTask('Worker cannot assign');

    return request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/assignment`)
      .set('X-User-Id', WORKER_ID)
      .send({ assigneeId: WORKER_ID, expectedVersion: 1 })
      .expect(403)
      .expect((res) => {
        expect(res.body.error.code).toBe('FORBIDDEN_ROLE');
      });
  });

  it('assign to a non-worker -> 409 ASSIGNEE_MUST_BE_WORKER', async () => {
    const taskId = await createTask('Assign to manager');

    return request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/assignment`)
      .set('X-User-Id', MANAGER_ID)
      .send({ assigneeId: MANAGER_ID, expectedVersion: 1 })
      .expect(409)
      .expect((res) => {
        expect(res.body.error.code).toBe('ASSIGNEE_MUST_BE_WORKER');
      });
  });

  it('missing expectedVersion -> 400', async () => {
    const taskId = await createTask('Missing expectedVersion');

    return request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/assignment`)
      .set('X-User-Id', MANAGER_ID)
      .send({ assigneeId: WORKER_ID })
      .expect(400);
  });

  it('stale expectedVersion -> 409 CONCURRENT_UPDATE', async () => {
    const taskId = await createTask('Stale version');

    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/assignment`)
      .set('X-User-Id', MANAGER_ID)
      .send({ assigneeId: WORKER_ID, expectedVersion: 1 })
      .expect(200);

    return request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/assignment`)
      .set('X-User-Id', MANAGER_ID)
      .send({ assigneeId: WORKER_2_ID, expectedVersion: 1 })
      .expect(409)
      .expect((res) => {
        expect(res.body.error.code).toBe('CONCURRENT_UPDATE');
      });
  });

  it('reassign an ASSIGNED task to a different worker -> 200 REASSIGNED', async () => {
    const taskId = await createTask('Reassignable task');

    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/assignment`)
      .set('X-User-Id', MANAGER_ID)
      .send({ assigneeId: WORKER_ID, expectedVersion: 1 })
      .expect(200);

    const res = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/assignment`)
      .set('X-User-Id', MANAGER_ID)
      .send({ assigneeId: WORKER_2_ID, expectedVersion: 2 })
      .expect(200);

    expect(res.body.task.assignee.id).toBe(WORKER_2_ID);
    expect(res.body.task.version).toBe(3);

    const events = await dataSource.getRepository(TaskEvent).find({
      where: { taskId, type: TaskEventType.REASSIGNED },
    });
    expect(events.length).toBe(1);
    expect(events[0].fromAssigneeId).toBe(WORKER_ID);
    expect(events[0].toAssigneeId).toBe(WORKER_2_ID);
  });

  it('assigning an IN_PROGRESS task -> 409 TASK_IN_PROGRESS_CANNOT_BE_REASSIGNED', async () => {
    const seeded = await dataSource.getRepository(Task).save(
      dataSource.getRepository(Task).create({
        title: 'In progress task',
        description: null,
        status: TaskStatus.IN_PROGRESS,
        creatorId: MANAGER_ID,
        assigneeId: WORKER_ID,
        assignedAt: new Date(),
      }),
    );
    createdTaskIds.push(seeded.id);

    return request(app.getHttpServer())
      .post(`/api/v1/tasks/${seeded.id}/assignment`)
      .set('X-User-Id', MANAGER_ID)
      .send({ assigneeId: WORKER_2_ID, expectedVersion: seeded.version })
      .expect(409)
      .expect((res) => {
        expect(res.body.error.code).toBe(
          'TASK_IN_PROGRESS_CANNOT_BE_REASSIGNED',
        );
      });
  });

  const assignToWorker = async (taskId: string): Promise<number> => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/assignment`)
      .set('X-User-Id', MANAGER_ID)
      .send({ assigneeId: WORKER_ID, expectedVersion: 1 })
      .expect(200);
    return res.body.task.version;
  };

  it('assigned worker advances ASSIGNED -> IN_PROGRESS -> 200 with incremented version', async () => {
    const taskId = await createTask('Advance to in progress');
    const version = await assignToWorker(taskId);

    const res = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/status`)
      .set('X-User-Id', WORKER_ID)
      .send({ status: 'IN_PROGRESS', expectedVersion: version })
      .expect(200);

    expect(res.body.id).toBe(taskId);
    expect(res.body.status).toBe('IN_PROGRESS');
    expect(res.body.version).toBe(version + 1);
    expect(res.body.updatedAt).toBeDefined();
  });

  it('assigned worker completes IN_PROGRESS -> COMPLETED -> 200 and sets completedAt', async () => {
    const taskId = await createTask('Advance to completed');
    const assignedVersion = await assignToWorker(taskId);

    const started = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/status`)
      .set('X-User-Id', WORKER_ID)
      .send({ status: 'IN_PROGRESS', expectedVersion: assignedVersion })
      .expect(200);

    const completed = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/status`)
      .set('X-User-Id', WORKER_ID)
      .send({ status: 'COMPLETED', expectedVersion: started.body.version })
      .expect(200);

    expect(completed.body.status).toBe('COMPLETED');

    const persisted = await dataSource
      .getRepository(Task)
      .findOneOrFail({ where: { id: taskId } });
    expect(persisted.completedAt).toBeInstanceOf(Date);
  });

  it('worker backward move IN_PROGRESS -> ASSIGNED -> 409 INVALID_STATUS_TRANSITION', async () => {
    const taskId = await createTask('Backward move');
    const assignedVersion = await assignToWorker(taskId);

    const started = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/status`)
      .set('X-User-Id', WORKER_ID)
      .send({ status: 'IN_PROGRESS', expectedVersion: assignedVersion })
      .expect(200);

    return request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/status`)
      .set('X-User-Id', WORKER_ID)
      .send({ status: 'ASSIGNED', expectedVersion: started.body.version })
      .expect(409)
      .expect((res) => {
        expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
      });
  });

  it('manager cannot set status -> 403 FORBIDDEN_ROLE', async () => {
    const taskId = await createTask('Manager sets status');
    const version = await assignToWorker(taskId);

    return request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/status`)
      .set('X-User-Id', MANAGER_ID)
      .send({ status: 'IN_PROGRESS', expectedVersion: version })
      .expect(403)
      .expect((res) => {
        expect(res.body.error.code).toBe('FORBIDDEN_ROLE');
      });
  });

  it("another worker advancing someone else's task -> 403 FORBIDDEN_ROLE", async () => {
    const taskId = await createTask('Other worker status');
    const version = await assignToWorker(taskId);

    return request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/status`)
      .set('X-User-Id', WORKER_2_ID)
      .send({ status: 'IN_PROGRESS', expectedVersion: version })
      .expect(403)
      .expect((res) => {
        expect(res.body.error.code).toBe('FORBIDDEN_ROLE');
      });
  });

  it('status update missing expectedVersion -> 400', async () => {
    const taskId = await createTask('Status missing version');
    await assignToWorker(taskId);

    return request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/status`)
      .set('X-User-Id', WORKER_ID)
      .send({ status: 'IN_PROGRESS' })
      .expect(400);
  });

  it('status update with stale expectedVersion -> 409 CONCURRENT_UPDATE', async () => {
    const taskId = await createTask('Status stale version');
    await assignToWorker(taskId);

    return request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/status`)
      .set('X-User-Id', WORKER_ID)
      .send({ status: 'IN_PROGRESS', expectedVersion: 1 })
      .expect(409)
      .expect((res) => {
        expect(res.body.error.code).toBe('CONCURRENT_UPDATE');
      });
  });

  it('worker attempts ASSIGNED -> COMPLETED skip -> 409 INVALID_STATUS_TRANSITION', async () => {
    const taskId = await createTask('Skip to completed');
    const version = await assignToWorker(taskId);

    return request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/status`)
      .set('X-User-Id', WORKER_ID)
      .send({ status: 'COMPLETED', expectedVersion: version })
      .expect(409)
      .expect((res) => {
        expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
      });
  });

  const advanceStatus = async (
    taskId: string,
    status: string,
    expectedVersion: number,
  ): Promise<number> => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId}/status`)
      .set('X-User-Id', WORKER_ID)
      .send({ status, expectedVersion })
      .expect(200);
    return res.body.version;
  };

  const driveToInProgress = async (title: string): Promise<string> => {
    const taskId = await createTask(title);
    const assignedVersion = await assignToWorker(taskId);
    await advanceStatus(taskId, 'IN_PROGRESS', assignedVersion);
    return taskId;
  };

  it('manager reopens a COMPLETED task with a reason -> 200 ASSIGNED, completedAt cleared, REOPENED event has reason', async () => {
    const taskId = await createTask('Reopen from completed');
    const assignedVersion = await assignToWorker(taskId);
    const inProgressVersion = await advanceStatus(
      taskId,
      'IN_PROGRESS',
      assignedVersion,
    );
    const completedVersion = await advanceStatus(
      taskId,
      'COMPLETED',
      inProgressVersion,
    );

    const reason = 'Measurements were incorrect; redo the roof capture';
    const res = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/reopen`)
      .set('X-User-Id', MANAGER_ID)
      .send({ reason, expectedVersion: completedVersion })
      .expect(200);

    expect(res.body.status).toBe('ASSIGNED');
    expect(res.body.completedAt).toBeNull();
    expect(res.body.assignee.id).toBe(WORKER_ID);
    expect(res.body.version).toBe(completedVersion + 1);

    const persisted = await dataSource
      .getRepository(Task)
      .findOneOrFail({ where: { id: taskId } });
    expect(persisted.completedAt).toBeNull();
    expect(persisted.status).toBe(TaskStatus.ASSIGNED);

    const events = await dataSource.getRepository(TaskEvent).find({
      where: { taskId, type: TaskEventType.REOPENED },
    });
    expect(events.length).toBe(1);
    expect(events[0].metadata).toMatchObject({ reason });
  });

  it('manager reopens an IN_PROGRESS task with a reason -> 200 ASSIGNED', async () => {
    const taskId = await driveToInProgress('Reopen from in progress');

    const current = await dataSource
      .getRepository(Task)
      .findOneOrFail({ where: { id: taskId } });

    const res = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/reopen`)
      .set('X-User-Id', MANAGER_ID)
      .send({ reason: 'Needs rework', expectedVersion: current.version })
      .expect(200);

    expect(res.body.status).toBe('ASSIGNED');
    expect(res.body.assignee.id).toBe(WORKER_ID);
  });

  it('worker attempts reopen -> 403 FORBIDDEN_ROLE', async () => {
    const taskId = await driveToInProgress('Worker reopen forbidden');

    const current = await dataSource
      .getRepository(Task)
      .findOneOrFail({ where: { id: taskId } });

    return request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/reopen`)
      .set('X-User-Id', WORKER_ID)
      .send({ reason: 'let me redo it', expectedVersion: current.version })
      .expect(403)
      .expect((res) => {
        expect(res.body.error.code).toBe('FORBIDDEN_ROLE');
      });
  });

  it('reopen without a reason -> 400', async () => {
    const taskId = await driveToInProgress('Reopen missing reason');

    const current = await dataSource
      .getRepository(Task)
      .findOneOrFail({ where: { id: taskId } });

    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/reopen`)
      .set('X-User-Id', MANAGER_ID)
      .send({ expectedVersion: current.version })
      .expect(400);

    return request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/reopen`)
      .set('X-User-Id', MANAGER_ID)
      .send({ reason: '', expectedVersion: current.version })
      .expect(400);
  });

  it('reopen an ASSIGNED task (nothing to reopen) -> 409 NOTHING_TO_REOPEN', async () => {
    const taskId = await createTask('Reopen assigned');
    const assignedVersion = await assignToWorker(taskId);

    return request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/reopen`)
      .set('X-User-Id', MANAGER_ID)
      .send({ reason: 'no-op', expectedVersion: assignedVersion })
      .expect(409)
      .expect((res) => {
        expect(res.body.error.code).toBe('NOTHING_TO_REOPEN');
      });
  });

  it('reopen with a stale expectedVersion -> 409 CONCURRENT_UPDATE', async () => {
    const taskId = await driveToInProgress('Reopen stale version');

    return request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/reopen`)
      .set('X-User-Id', MANAGER_ID)
      .send({ reason: 'stale', expectedVersion: 1 })
      .expect(409)
      .expect((res) => {
        expect(res.body.error.code).toBe('CONCURRENT_UPDATE');
      });
  });

  it('a write racing an in-flight concurrent update -> CONCURRENT_UPDATE, stale write never lands', async () => {
    const taskId = await createTask('True concurrency race');
    const assignedVersion = await assignToWorker(taskId);
    const version = await advanceStatus(taskId, 'IN_PROGRESS', assignedVersion);

    const tasksService = app.get(TasksService);
    const worker = await dataSource
      .getRepository(User)
      .findOneOrFail({ where: { id: WORKER_ID } });

    const concurrentWriter = dataSource.createQueryRunner();
    await concurrentWriter.connect();
    await concurrentWriter.startTransaction();
    try {
      await concurrentWriter.manager.increment(
        Task,
        { id: taskId },
        'version',
        1,
      );

      const racingComplete = tasksService.updateStatus(
        taskId,
        { status: TaskStatus.COMPLETED, expectedVersion: version },
        worker,
      );
      const assertion = expect(racingComplete).rejects.toMatchObject({
        code: ErrorCode.CONCURRENT_UPDATE,
      });

      await new Promise((resolve) => setTimeout(resolve, 200));
      await concurrentWriter.commitTransaction();

      await assertion;
    } finally {
      await concurrentWriter.release();
    }

    const persisted = await dataSource
      .getRepository(Task)
      .findOneOrFail({ where: { id: taskId } });
    expect(persisted.status).toBe(TaskStatus.IN_PROGRESS);
    expect(persisted.version).toBe(version + 1);
  });

  it('worker my-queue includes their assigned in-flight tasks', async () => {
    const taskId = await createTask('My queue task');
    await assignToWorker(taskId);

    const res = await request(app.getHttpServer())
      .get('/api/v1/tasks/my-queue')
      .set('X-User-Id', WORKER_ID)
      .expect(200);

    expect(Array.isArray(res.body.data)).toBe(true);
    const ids = res.body.data.map((t: { id: string }) => t.id);
    expect(ids).toContain(taskId);
    for (const task of res.body.data) {
      expect(task.assignee?.id).toBe(WORKER_ID);
      expect(['ASSIGNED', 'IN_PROGRESS']).toContain(task.status);
    }
  });

  it('manager calling my-queue -> 403 FORBIDDEN_ROLE', () => {
    return request(app.getHttpServer())
      .get('/api/v1/tasks/my-queue')
      .set('X-User-Id', MANAGER_ID)
      .expect(403)
      .expect((res) => {
        expect(res.body.error.code).toBe('FORBIDDEN_ROLE');
      });
  });

  it('my-queue hides COMPLETED by default but shows it with ?status=COMPLETED', async () => {
    const taskId = await createTask('My queue completed');
    const assignedVersion = await assignToWorker(taskId);
    const inProgressVersion = await advanceStatus(
      taskId,
      'IN_PROGRESS',
      assignedVersion,
    );
    await advanceStatus(taskId, 'COMPLETED', inProgressVersion);

    const defaultRes = await request(app.getHttpServer())
      .get('/api/v1/tasks/my-queue')
      .set('X-User-Id', WORKER_ID)
      .expect(200);
    const defaultIds = defaultRes.body.data.map((t: { id: string }) => t.id);
    expect(defaultIds).not.toContain(taskId);

    const completedRes = await request(app.getHttpServer())
      .get('/api/v1/tasks/my-queue')
      .query({ status: 'COMPLETED' })
      .set('X-User-Id', WORKER_ID)
      .expect(200);
    const completedIds = completedRes.body.data.map(
      (t: { id: string }) => t.id,
    );
    expect(completedIds).toContain(taskId);
  });

  it('manager gets task detail with events and notifications', async () => {
    const taskId = await createTask('Detail task');
    emailSender.failNext = false;
    await assignToWorker(taskId);

    const res = await request(app.getHttpServer())
      .get(`/api/v1/tasks/${taskId}`)
      .set('X-User-Id', MANAGER_ID)
      .expect(200);

    expect(res.body.id).toBe(taskId);
    expect(res.body.assignee.id).toBe(WORKER_ID);
    expect(res.body.assignee.email).toBe('noah.worker@example.com');
    expect(res.body.version).toBeDefined();

    const eventTypes = res.body.events.map((e: { type: string }) => e.type);
    expect(eventTypes).toContain('CREATED');
    expect(eventTypes).toContain('ASSIGNED');

    expect(res.body.notifications.length).toBeGreaterThanOrEqual(1);
    expect(res.body.notifications[0].status).toBeDefined();
  });

  it('assigned worker gets task detail -> 200', async () => {
    const taskId = await createTask('Detail worker own');
    await assignToWorker(taskId);

    return request(app.getHttpServer())
      .get(`/api/v1/tasks/${taskId}`)
      .set('X-User-Id', WORKER_ID)
      .expect(200)
      .expect((res) => {
        expect(res.body.id).toBe(taskId);
      });
  });

  it("worker fetching another's task by id -> 404 TASK_NOT_FOUND", async () => {
    const taskId = await createTask('Detail other worker');
    await assignToWorker(taskId);

    return request(app.getHttpServer())
      .get(`/api/v1/tasks/${taskId}`)
      .set('X-User-Id', WORKER_2_ID)
      .expect(404)
      .expect((res) => {
        expect(res.body.error.code).toBe('TASK_NOT_FOUND');
      });
  });

  it('detail for a non-existent task id -> 404 TASK_NOT_FOUND', () => {
    return request(app.getHttpServer())
      .get('/api/v1/tasks/99999999-9999-9999-9999-999999999999')
      .set('X-User-Id', MANAGER_ID)
      .expect(404)
      .expect((res) => {
        expect(res.body.error.code).toBe('TASK_NOT_FOUND');
      });
  });

  it('manager gets task events -> 200 array with types', async () => {
    const taskId = await createTask('Events task');
    await assignToWorker(taskId);

    const res = await request(app.getHttpServer())
      .get(`/api/v1/tasks/${taskId}/events`)
      .set('X-User-Id', MANAGER_ID)
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    const types = res.body.map((e: { type: string }) => e.type);
    expect(types).toContain('CREATED');
    expect(types).toContain('ASSIGNED');
    expect(res.body[0].actor.id).toBeDefined();
  });

  it("non-owner worker fetching another's events -> 404 TASK_NOT_FOUND", async () => {
    const taskId = await createTask('Events other worker');
    await assignToWorker(taskId);

    return request(app.getHttpServer())
      .get(`/api/v1/tasks/${taskId}/events`)
      .set('X-User-Id', WORKER_2_ID)
      .expect(404)
      .expect((res) => {
        expect(res.body.error.code).toBe('TASK_NOT_FOUND');
      });
  });

  it('manager gets task notifications -> 200 array with status', async () => {
    const taskId = await createTask('Notifications task');
    emailSender.failNext = false;
    await assignToWorker(taskId);

    const res = await request(app.getHttpServer())
      .get(`/api/v1/tasks/${taskId}/notifications`)
      .set('X-User-Id', MANAGER_ID)
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(1);
    expect(res.body[0].status).toBeDefined();
    expect(res.body[0].recipientEmail).toBeDefined();
  });

  it('worker fetching notifications -> 403 FORBIDDEN_ROLE', async () => {
    const taskId = await createTask('Notifications worker forbidden');
    await assignToWorker(taskId);

    return request(app.getHttpServer())
      .get(`/api/v1/tasks/${taskId}/notifications`)
      .set('X-User-Id', WORKER_ID)
      .expect(403)
      .expect((res) => {
        expect(res.body.error.code).toBe('FORBIDDEN_ROLE');
      });
  });

  const assignWithFailedNotification = async (
    title: string,
  ): Promise<{ taskId: string; notificationId: string }> => {
    const taskId = await createTask(title);
    emailSender.failNext = true;

    const res = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/assignment`)
      .set('X-User-Id', MANAGER_ID)
      .send({ assigneeId: WORKER_ID, expectedVersion: 1 })
      .expect(200);

    expect(res.body.notification.status).toBe('FAILED');
    return { taskId, notificationId: res.body.notification.id };
  };

  it('manager resends a FAILED notification -> 200 SENT, records a send', async () => {
    const { taskId, notificationId } = await assignWithFailedNotification(
      'Resend failed notification',
    );
    emailSender.failNext = false;
    const before = emailSender.sent.length;

    const res = await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/notifications/${notificationId}/resend`)
      .set('X-User-Id', MANAGER_ID)
      .expect(200);

    expect(res.body.notification.status).toBe('SENT');
    expect(res.body.notification.providerMessageId).toBeDefined();
    expect(res.body.notification.sentAt).toBeDefined();
    expect(emailSender.sent.length).toBe(before + 1);
    expect(emailSender.sent[emailSender.sent.length - 1].to).toBe(
      'noah.worker@example.com',
    );
  });

  it('resending an already SENT notification -> 409 NOTIFICATION_ALREADY_SENT', async () => {
    const { taskId, notificationId } = await assignWithFailedNotification(
      'Resend already sent',
    );
    emailSender.failNext = false;

    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/notifications/${notificationId}/resend`)
      .set('X-User-Id', MANAGER_ID)
      .expect(200);

    return request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/notifications/${notificationId}/resend`)
      .set('X-User-Id', MANAGER_ID)
      .expect(409)
      .expect((res) => {
        expect(res.body.error.code).toBe('NOTIFICATION_ALREADY_SENT');
      });
  });

  it('resend that fails again -> 502 EMAIL_DELIVERY_FAILED, notification stays FAILED', async () => {
    const { taskId, notificationId } =
      await assignWithFailedNotification('Resend fails again');
    emailSender.failNext = true;

    await request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/notifications/${notificationId}/resend`)
      .set('X-User-Id', MANAGER_ID)
      .expect(502)
      .expect((res) => {
        expect(res.body.error.code).toBe('EMAIL_DELIVERY_FAILED');
      });

    const persisted = await dataSource
      .getRepository(AssignmentNotification)
      .findOneOrFail({ where: { id: notificationId } });
    expect(persisted.status).toBe(NotificationStatus.FAILED);
    expect(persisted.failureReason).toBeTruthy();
  });

  it('resend a non-existent notification id -> 404 NOTIFICATION_NOT_FOUND', async () => {
    const taskId = await createTask('Resend missing notification');

    return request(app.getHttpServer())
      .post(
        `/api/v1/tasks/${taskId}/notifications/99999999-9999-9999-9999-999999999999/resend`,
      )
      .set('X-User-Id', MANAGER_ID)
      .expect(404)
      .expect((res) => {
        expect(res.body.error.code).toBe('NOTIFICATION_NOT_FOUND');
      });
  });

  it('resend a notification that belongs to a different task -> 404 NOTIFICATION_NOT_FOUND', async () => {
    const { notificationId } = await assignWithFailedNotification(
      'Resend notification owner',
    );
    const otherTaskId = await createTask('Resend notification other task');

    return request(app.getHttpServer())
      .post(
        `/api/v1/tasks/${otherTaskId}/notifications/${notificationId}/resend`,
      )
      .set('X-User-Id', MANAGER_ID)
      .expect(404)
      .expect((res) => {
        expect(res.body.error.code).toBe('NOTIFICATION_NOT_FOUND');
      });
  });

  it('worker attempts resend -> 403 FORBIDDEN_ROLE', async () => {
    const { taskId, notificationId } = await assignWithFailedNotification(
      'Resend worker forbidden',
    );

    return request(app.getHttpServer())
      .post(`/api/v1/tasks/${taskId}/notifications/${notificationId}/resend`)
      .set('X-User-Id', WORKER_ID)
      .expect(403)
      .expect((res) => {
        expect(res.body.error.code).toBe('FORBIDDEN_ROLE');
      });
  });
});
