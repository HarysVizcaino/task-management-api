import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module';
import { HttpExceptionFilter } from './../src/common/errors/http-exception.filter';
import { Task } from './../src/tasks/entities/task.entity';
import { TaskStatus } from './../src/tasks/enums/task-status.enum';
import { User } from './../src/users/entities/user.entity';
import { UserRole } from './../src/users/enums/user-role.enum';

const MANAGER_ID = '11111111-1111-1111-1111-111111111111';
const WORKER_ID = '22222222-2222-2222-2222-222222222222';

describe('Tasks (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let workerTaskId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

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
    await dataSource.getRepository(Task).delete({ id: workerTaskId });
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
});
