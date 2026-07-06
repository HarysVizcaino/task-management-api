import { ErrorCode } from './error-code.enum';

export class ErrorDetail {
  code: ErrorCode;
  message: string;
  details?: Record<string, unknown>;
  requestId?: string;
}

export class ErrorResponse {
  error: ErrorDetail;
}
