import { HttpStatus, Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Response } from 'express';
import { UsersService } from '../../users/users.service';
import { DomainError } from '../errors/domain-error';
import { ErrorCode } from '../errors/error-code.enum';
import { UUID_FORMAT } from '../validation/uuid.constant';
import { RequestWithUser } from './authenticated-user.interface';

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
