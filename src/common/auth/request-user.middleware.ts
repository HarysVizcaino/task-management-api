import { HttpStatus, Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Response } from 'express';
import { UsersService } from '../../users/users.service';
import { DomainError } from '../errors/domain-error';
import { ErrorCode } from '../errors/error-code.enum';
import { RequestWithUser } from './authenticated-user.interface';

// Format-only check, not isUUID(): the seeded actor IDs (§9) are not RFC-4122
// compliant, but Postgres accepts them. This still rejects malformed input
// before it reaches the DB and triggers an uuid cast error.
const UUID_FORMAT =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class RequestUserMiddleware implements NestMiddleware {
  constructor(private readonly users: UsersService) {}

  async use(
    req: RequestWithUser,
    _res: Response,
    next: NextFunction,
  ): Promise<void> {
    const userId = req.header('x-user-id');

    if (!userId) {
      throw new DomainError(
        ErrorCode.AUTH_REQUIRED,
        'Missing X-User-Id header',
        HttpStatus.UNAUTHORIZED,
      );
    }

    if (!UUID_FORMAT.test(userId)) {
      throw new DomainError(
        ErrorCode.INVALID_ACTOR,
        'Unknown or inactive user',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const user = await this.users.findById(userId);

    if (!user || !user.isActive) {
      throw new DomainError(
        ErrorCode.INVALID_ACTOR,
        'Unknown or inactive user',
        HttpStatus.UNAUTHORIZED,
      );
    }

    req.currentUser = user;
    next();
  }
}
