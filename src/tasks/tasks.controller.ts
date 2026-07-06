import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { ErrorResponse } from '../common/errors/error-response';
import { ApiPaginatedResponse } from '../common/pagination/api-paginated-response.decorator';
import { NotificationResponse } from '../notifications/notification.mapper';
import { User } from '../users/entities/user.entity';
import { AssignTaskDto } from './dto/assign-task.dto';
import { CreateTaskDto } from './dto/create-task.dto';
import { ListTasksQueryDto } from './dto/list-tasks-query.dto';
import { MyQueueQueryDto } from './dto/my-queue-query.dto';
import { ReopenTaskDto } from './dto/reopen-task.dto';
import { UpdateTaskStatusDto } from './dto/update-task-status.dto';
import {
  AssignTaskResponse,
  EventResponse,
  ResendNotificationResponse,
  TaskDetailResponse,
  TaskResponse,
  TaskStatusResponse,
} from './task.mapper';
import { TasksService } from './tasks.service';

@ApiTags('tasks')
@ApiBadRequestResponse({
  type: ErrorResponse,
  description: 'Invalid payload (VALIDATION_ERROR)',
})
@ApiUnauthorizedResponse({
  type: ErrorResponse,
  description: 'Missing or unknown X-User-Id (AUTH_REQUIRED, INVALID_ACTOR)',
})
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a task (manager only)' })
  @ApiCreatedResponse({ type: TaskResponse })
  @ApiForbiddenResponse({ type: ErrorResponse, description: 'FORBIDDEN_ROLE' })
  create(@Body() dto: CreateTaskDto, @CurrentUser() user: User) {
    return this.tasks.create(dto, user);
  }

  @Get()
  @ApiOperation({ summary: 'List all tasks with filters (manager only)' })
  @ApiPaginatedResponse(TaskResponse)
  @ApiForbiddenResponse({ type: ErrorResponse, description: 'FORBIDDEN_ROLE' })
  list(@Query() query: ListTasksQueryDto, @CurrentUser() user: User) {
    return this.tasks.list(query, user);
  }

  @Get('my-queue')
  @ApiOperation({ summary: "List the acting worker's own tasks" })
  @ApiPaginatedResponse(TaskResponse)
  @ApiForbiddenResponse({ type: ErrorResponse, description: 'FORBIDDEN_ROLE' })
  getMyQueue(@Query() query: MyQueueQueryDto, @CurrentUser() user: User) {
    return this.tasks.getMyQueue(query, user);
  }

  @Get(':taskId')
  @ApiOperation({ summary: 'Task detail with events and notifications' })
  @ApiOkResponse({ type: TaskDetailResponse })
  @ApiNotFoundResponse({
    type: ErrorResponse,
    description:
      "TASK_NOT_FOUND (also when a worker requests another worker's task)",
  })
  getDetail(@Param('taskId') taskId: string, @CurrentUser() user: User) {
    return this.tasks.getDetail(taskId, user);
  }

  @Get(':taskId/events')
  @ApiOperation({ summary: 'Audit trail of a task' })
  @ApiOkResponse({ type: EventResponse, isArray: true })
  @ApiNotFoundResponse({ type: ErrorResponse, description: 'TASK_NOT_FOUND' })
  getEvents(@Param('taskId') taskId: string, @CurrentUser() user: User) {
    return this.tasks.getEvents(taskId, user);
  }

  @Get(':taskId/notifications')
  @ApiOperation({ summary: 'Assignment notifications of a task' })
  @ApiOkResponse({ type: NotificationResponse, isArray: true })
  @ApiNotFoundResponse({ type: ErrorResponse, description: 'TASK_NOT_FOUND' })
  getNotifications(@Param('taskId') taskId: string, @CurrentUser() user: User) {
    return this.tasks.getNotifications(taskId, user);
  }

  @Post(':taskId/notifications/:notificationId/resend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Resend a failed assignment notification (manager only)',
  })
  @ApiOkResponse({ type: ResendNotificationResponse })
  @ApiForbiddenResponse({ type: ErrorResponse, description: 'FORBIDDEN_ROLE' })
  @ApiNotFoundResponse({
    type: ErrorResponse,
    description: 'TASK_NOT_FOUND, NOTIFICATION_NOT_FOUND',
  })
  @ApiConflictResponse({
    type: ErrorResponse,
    description: 'NOTIFICATION_ALREADY_SENT',
  })
  resendNotification(
    @Param('taskId') taskId: string,
    @Param('notificationId') notificationId: string,
    @CurrentUser() user: User,
  ) {
    return this.tasks.resendNotification(taskId, notificationId, user);
  }

  @Post(':taskId/assignment')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Assign or reassign a task (manager only); an email failure never fails the assignment',
  })
  @ApiOkResponse({ type: AssignTaskResponse })
  @ApiForbiddenResponse({ type: ErrorResponse, description: 'FORBIDDEN_ROLE' })
  @ApiNotFoundResponse({
    type: ErrorResponse,
    description: 'TASK_NOT_FOUND, USER_NOT_FOUND',
  })
  @ApiConflictResponse({
    type: ErrorResponse,
    description:
      'ASSIGNEE_MUST_BE_WORKER, TASK_ALREADY_COMPLETED, TASK_IN_PROGRESS_CANNOT_BE_REASSIGNED, CONCURRENT_UPDATE',
  })
  assign(
    @Param('taskId') taskId: string,
    @Body() dto: AssignTaskDto,
    @CurrentUser() user: User,
  ) {
    return this.tasks.assign(taskId, dto, user);
  }

  @Patch(':taskId/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Advance status (assigned worker only): ASSIGNED -> IN_PROGRESS -> COMPLETED',
  })
  @ApiOkResponse({ type: TaskStatusResponse })
  @ApiForbiddenResponse({ type: ErrorResponse, description: 'FORBIDDEN_ROLE' })
  @ApiNotFoundResponse({ type: ErrorResponse, description: 'TASK_NOT_FOUND' })
  @ApiConflictResponse({
    type: ErrorResponse,
    description: 'INVALID_STATUS_TRANSITION, CONCURRENT_UPDATE',
  })
  updateStatus(
    @Param('taskId') taskId: string,
    @Body() dto: UpdateTaskStatusDto,
    @CurrentUser() user: User,
  ) {
    return this.tasks.updateStatus(taskId, dto, user);
  }

  @Post(':taskId/reopen')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reopen a task back to ASSIGNED with a reason (manager only)',
  })
  @ApiOkResponse({ type: TaskResponse })
  @ApiForbiddenResponse({ type: ErrorResponse, description: 'FORBIDDEN_ROLE' })
  @ApiNotFoundResponse({ type: ErrorResponse, description: 'TASK_NOT_FOUND' })
  @ApiConflictResponse({
    type: ErrorResponse,
    description: 'NOTHING_TO_REOPEN, CONCURRENT_UPDATE',
  })
  reopen(
    @Param('taskId') taskId: string,
    @Body() dto: ReopenTaskDto,
    @CurrentUser() user: User,
  ) {
    return this.tasks.reopen(taskId, dto, user);
  }
}
