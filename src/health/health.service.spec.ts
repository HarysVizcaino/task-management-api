import { DataSource } from 'typeorm';
import { EmailSender } from '../notifications/services/email-sender.interface';
import { HealthService } from './health.service';

const buildDataSource = (query: jest.Mock) =>
  ({ query }) as unknown as DataSource;

const buildEmailSender = (verify: jest.Mock) =>
  ({ verify }) as unknown as EmailSender;

describe('HealthService', () => {
  it('reports db up and smtp up when both succeed', async () => {
    const service = new HealthService(
      buildDataSource(jest.fn().mockResolvedValue([{ '?column?': 1 }])),
      buildEmailSender(jest.fn().mockResolvedValue(true)),
    );

    await expect(service.readiness()).resolves.toEqual({
      status: 'ok',
      db: 'up',
      smtp: 'up',
    });
  });

  it('reports db down and degraded status when the query throws', async () => {
    const service = new HealthService(
      buildDataSource(jest.fn().mockRejectedValue(new Error('no db'))),
      buildEmailSender(jest.fn().mockResolvedValue(true)),
    );

    await expect(service.readiness()).resolves.toEqual({
      status: 'degraded',
      db: 'down',
      smtp: 'up',
    });
  });

  it('reports smtp degraded but keeps db-driven ok status', async () => {
    const service = new HealthService(
      buildDataSource(jest.fn().mockResolvedValue([{ '?column?': 1 }])),
      buildEmailSender(jest.fn().mockResolvedValue(false)),
    );

    await expect(service.readiness()).resolves.toEqual({
      status: 'ok',
      db: 'up',
      smtp: 'degraded',
    });
  });
});
