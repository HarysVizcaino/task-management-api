import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { RequestWithUser } from './authenticated-user.interface';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<RequestWithUser>();
    return request.currentUser;
  },
);
