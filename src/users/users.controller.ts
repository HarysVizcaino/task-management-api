import { Controller, Get } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { ErrorResponse } from '../common/errors/error-response';
import { User } from './entities/user.entity';
import { toUserMeResponse, UserMeResponse } from './user.mapper';

@ApiTags('users')
@ApiUnauthorizedResponse({
  type: ErrorResponse,
  description: 'Missing or unknown X-User-Id (AUTH_REQUIRED, INVALID_ACTOR)',
})
@Controller('users')
export class UsersController {
  @Get('me')
  @ApiOperation({ summary: 'Profile of the acting user' })
  @ApiOkResponse({ type: UserMeResponse })
  me(@CurrentUser() user: User): UserMeResponse {
    return toUserMeResponse(user);
  }
}
