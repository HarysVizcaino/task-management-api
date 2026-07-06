import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { configureApp, configureSwagger } from './../src/app.setup';
import { EMAIL_SENDER } from './../src/notifications/services/email-sender.interface';
import { InMemoryEmailSender } from './../src/notifications/services/in-memory-email-sender.service';

describe('API docs (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(EMAIL_SENDER)
      .useClass(InMemoryEmailSender)
      .compile();

    app = configureApp(moduleFixture.createNestApplication());
    configureSwagger(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /docs serves the UI without X-User-Id', () => {
    return request(app.getHttpServer())
      .get('/docs')
      .expect(200)
      .expect('Content-Type', /html/);
  });

  it('GET /docs-json exposes the OpenAPI document without X-User-Id', async () => {
    const res = await request(app.getHttpServer())
      .get('/docs-json')
      .expect(200);

    expect(res.body.openapi).toBeDefined();
    expect(res.body.info.title).toBe('Task Management API');
  });

  it('documents every business endpoint under the global prefix', async () => {
    const res = await request(app.getHttpServer()).get('/docs-json');
    const paths = Object.keys(res.body.paths as Record<string, unknown>);

    expect(paths).toEqual(
      expect.arrayContaining([
        '/api/v1/tasks',
        '/api/v1/tasks/my-queue',
        '/api/v1/tasks/{taskId}',
        '/api/v1/tasks/{taskId}/events',
        '/api/v1/tasks/{taskId}/notifications',
        '/api/v1/tasks/{taskId}/notifications/{notificationId}/resend',
        '/api/v1/tasks/{taskId}/assignment',
        '/api/v1/tasks/{taskId}/status',
        '/api/v1/tasks/{taskId}/reopen',
        '/api/v1/users/me',
        '/health',
        '/health/ready',
      ]),
    );
  });

  it('declares X-User-Id as the global security scheme', async () => {
    const res = await request(app.getHttpServer()).get('/docs-json');

    expect(res.body.components.securitySchemes['X-User-Id']).toMatchObject({
      type: 'apiKey',
      in: 'header',
      name: 'X-User-Id',
    });
    expect(res.body.security).toEqual([{ 'X-User-Id': [] }]);
  });

  it('exempts health probes from the security requirement', async () => {
    const res = await request(app.getHttpServer()).get('/docs-json');

    expect(res.body.paths['/health'].get.security).toEqual([]);
    expect(res.body.paths['/health/ready'].get.security).toEqual([]);
  });
});
