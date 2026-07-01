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
import { CurrentUser } from '../common/auth/current-user.decorator';
import { User } from '../users/entities/user.entity';
import { AssignTaskDto } from './dto/assign-task.dto';
import { CreateTaskDto } from './dto/create-task.dto';
import { ListTasksQueryDto } from './dto/list-tasks-query.dto';
import { MyQueueQueryDto } from './dto/my-queue-query.dto';
import { ReopenTaskDto } from './dto/reopen-task.dto';
import { UpdateTaskStatusDto } from './dto/update-task-status.dto';
import { TasksService } from './tasks.service';

@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreateTaskDto, @CurrentUser() user: User) {
    return this.tasks.create(dto, user);
  }

  @Get()
  list(@Query() query: ListTasksQueryDto, @CurrentUser() user: User) {
    return this.tasks.list(query, user);
  }

  @Get('my-queue')
  getMyQueue(@Query() query: MyQueueQueryDto, @CurrentUser() user: User) {
    return this.tasks.getMyQueue(query, user);
  }

  @Get(':taskId')
  getDetail(@Param('taskId') taskId: string, @CurrentUser() user: User) {
    return this.tasks.getDetail(taskId, user);
  }

  @Get(':taskId/events')
  getEvents(@Param('taskId') taskId: string, @CurrentUser() user: User) {
    return this.tasks.getEvents(taskId, user);
  }

  @Get(':taskId/notifications')
  getNotifications(@Param('taskId') taskId: string, @CurrentUser() user: User) {
    return this.tasks.getNotifications(taskId, user);
  }

  @Post(':taskId/notifications/:notificationId/resend')
  @HttpCode(HttpStatus.OK)
  resendNotification(
    @Param('taskId') taskId: string,
    @Param('notificationId') notificationId: string,
    @CurrentUser() user: User,
  ) {
    return this.tasks.resendNotification(taskId, notificationId, user);
  }

  @Post(':taskId/assignment')
  @HttpCode(HttpStatus.OK)
  assign(
    @Param('taskId') taskId: string,
    @Body() dto: AssignTaskDto,
    @CurrentUser() user: User,
  ) {
    return this.tasks.assign(taskId, dto, user);
  }

  @Patch(':taskId/status')
  @HttpCode(HttpStatus.OK)
  updateStatus(
    @Param('taskId') taskId: string,
    @Body() dto: UpdateTaskStatusDto,
    @CurrentUser() user: User,
  ) {
    return this.tasks.updateStatus(taskId, dto, user);
  }

  @Post(':taskId/reopen')
  @HttpCode(HttpStatus.OK)
  reopen(
    @Param('taskId') taskId: string,
    @Body() dto: ReopenTaskDto,
    @CurrentUser() user: User,
  ) {
    return this.tasks.reopen(taskId, dto, user);
  }
}
