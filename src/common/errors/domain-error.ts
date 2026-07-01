import { HttpException, HttpStatus } from '@nestjs/common';
import { ErrorCode } from './error-code.enum';

export class DomainError extends HttpException {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    status: HttpStatus,
    public readonly details?: Record<string, unknown>,
  ) {
    super({ code, message, details }, status);
  }

  static forbidden(
    message: string,
    details?: Record<string, unknown>,
  ): DomainError {
    return new DomainError(
      ErrorCode.FORBIDDEN_ROLE,
      message,
      HttpStatus.FORBIDDEN,
      details,
    );
  }

  static notFound(
    code: ErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ): DomainError {
    return new DomainError(code, message, HttpStatus.NOT_FOUND, details);
  }

  static conflict(
    code: ErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ): DomainError {
    return new DomainError(code, message, HttpStatus.CONFLICT, details);
  }

  static badRequest(
    code: ErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ): DomainError {
    return new DomainError(code, message, HttpStatus.BAD_REQUEST, details);
  }

  static badGateway(
    code: ErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ): DomainError {
    return new DomainError(code, message, HttpStatus.BAD_GATEWAY, details);
  }
}
