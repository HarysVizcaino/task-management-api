import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module';
import { HttpExceptionFilter } from './../src/common/errors/http-exception.filter';
import { User } from './../src/users/entities/user.entity';
import { UserRole } from './../src/users/enums/user-role.enum';

const MANAGER_ID = '11111111-1111-1111-1111-111111111111';

describe('RequestUserMiddleware (e2e)', () => {
  let app: INestApplication;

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

    await app.get(DataSource).getRepository(User).upsert(
      {
        id: MANAGER_ID,
        name: 'Maya Manager',
        email: 'maya.manager@example.com',
        role: UserRole.MANAGER,
        isActive: true,
      },
      ['id'],
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('401 AUTH_REQUIRED when X-User-Id is missing', () => {
    return request(app.getHttpServer())
      .get('/api/v1/users/me')
      .expect(401)
      .expect((res) => {
        expect(res.body.error.code).toBe('AUTH_REQUIRED');
      });
  });

  it('401 INVALID_ACTOR when X-User-Id is not a known user', () => {
    return request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('X-User-Id', '99999999-9999-9999-9999-999999999999')
      .expect(401)
      .expect((res) => {
        expect(res.body.error.code).toBe('INVALID_ACTOR');
      });
  });

  it('200 and returns the current user for a valid seeded manager', () => {
    return request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('X-User-Id', MANAGER_ID)
      .expect(200)
      .expect((res) => {
        expect(res.body).toMatchObject({ id: MANAGER_ID, role: 'MANAGER' });
      });
  });
});
