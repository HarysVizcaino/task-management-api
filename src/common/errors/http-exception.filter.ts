import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { RequestWithId } from '../observability/request-id.middleware';
import { DomainError } from './domain-error';
import { ErrorCode } from './error-code.enum';

interface ErrorBody {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    const requestId =
      (req as Partial<RequestWithId>).requestId ??
      req.header('x-request-id') ??
      undefined;

    const { status, body } = this.resolve(exception, requestId);
    res.status(status).json({ error: { ...body, requestId } });
  }

  private resolve(
    exception: unknown,
    requestId: string | undefined,
  ): { status: number; body: ErrorBody } {
    if (exception instanceof DomainError) {
      return {
        status: exception.getStatus(),
        body: {
          code: exception.code,
          message: exception.message,
          details: exception.details,
        },
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      return {
        status,
        body: this.fromHttpException(status, exception.getResponse()),
      };
    }

    this.logger.error(
      `Unhandled exception (requestId: ${requestId ?? 'none'})`,
      exception instanceof Error ? exception.stack : String(exception),
    );
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: {
        code: ErrorCode.INTERNAL_ERROR,
        message: 'Internal server error',
      },
    };
  }

  private fromHttpException(
    status: number,
    response: string | object,
  ): ErrorBody {
    if (status === HttpStatus.BAD_REQUEST) {
      const messages = this.extractMessages(response);
      return {
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Validation failed',
        details: messages ? { messages } : undefined,
      };
    }

    const fallback = HttpStatus[status] ?? 'ERROR';
    const message =
      typeof response === 'string'
        ? response
        : String((response as { message?: unknown }).message ?? fallback);
    return { code: fallback, message };
  }

  private extractMessages(response: string | object): string[] | undefined {
    if (
      typeof response === 'object' &&
      response !== null &&
      'message' in response
    ) {
      const message = (response as { message: unknown }).message;
      if (Array.isArray(message)) return message as string[];
      if (typeof message === 'string') return [message];
    }
    return undefined;
  }
}
