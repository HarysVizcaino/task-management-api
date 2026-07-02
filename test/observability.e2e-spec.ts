import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { configureApp } from './../src/app.setup';
import { UUID_FORMAT } from './../src/common/validation/uuid.constant';
import { EMAIL_SENDER } from './../src/notifications/services/email-sender.interface';
import { InMemoryEmailSender } from './../src/notifications/services/in-memory-email-sender.service';

describe('Request id (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(EMAIL_SENDER)
      .useClass(InMemoryEmailSender)
      .compile();

    app = configureApp(moduleFixture.createNestApplication());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('generates an X-Request-Id response header when the client does not send one', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);

    expect(res.headers['x-request-id']).toMatch(UUID_FORMAT);
  });

  it('echoes a client-provided X-Request-Id on the response', async () => {
    const res = await request(app.getHttpServer())
      .get('/health')
      .set('X-Request-Id', 'client-supplied-id-123')
      .expect(200);

    expect(res.headers['x-request-id']).toBe('client-supplied-id-123');
  });

  it('error bodies carry the client-provided request id', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('X-Request-Id', 'correlate-me')
      .expect(401);

    expect(res.body.error.requestId).toBe('correlate-me');
  });

  it('error bodies carry the generated request id when none was sent', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .expect(401);

    expect(res.body.error.requestId).toMatch(UUID_FORMAT);
    expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
  });
});
