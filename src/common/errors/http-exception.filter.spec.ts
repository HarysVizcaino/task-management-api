import { ArgumentsHost, HttpStatus, Logger } from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';

describe('HttpExceptionFilter', () => {
  const buildHost = (req: unknown, res: unknown): ArgumentsHost =>
    ({
      switchToHttp: () => ({
        getRequest: () => req,
        getResponse: () => res,
      }),
    }) as never;

  const buildResponse = () => {
    const res = { status: jest.fn(), json: jest.fn() };
    res.status.mockReturnValue(res);
    return res;
  };

  it('logs unhandled exceptions with the request id for correlation', () => {
    const errorLog = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const res = buildResponse();
    const req = { requestId: 'req-abc-123', header: () => undefined };

    new HttpExceptionFilter().catch(new Error('boom'), buildHost(req, res));

    expect(res.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(String(errorLog.mock.calls[0][0])).toContain('req-abc-123');
    errorLog.mockRestore();
  });

  it('responds with the error contract and echoes the request id in the body', () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const res = buildResponse();
    const req = { requestId: 'req-abc-123', header: () => undefined };

    new HttpExceptionFilter().catch(new Error('boom'), buildHost(req, res));

    expect(res.json).toHaveBeenCalledWith({
      error: expect.objectContaining({
        code: 'INTERNAL_ERROR',
        requestId: 'req-abc-123',
      }),
    });
    jest.restoreAllMocks();
  });
});
