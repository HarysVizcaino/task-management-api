import { IsEnum, IsIn, IsOptional, Matches } from 'class-validator';
import { PaginationDto } from '../../common/pagination/pagination.dto';
import { UUID_FORMAT } from '../../common/validation/uuid.constant';
import { TaskStatus } from '../enums/task-status.enum';

export const TASK_SORT_FIELDS = ['createdAt', 'updatedAt', 'assignedAt'];

export class ListTasksQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  @IsOptional()
  @Matches(UUID_FORMAT)
  assigneeId?: string;

  @IsOptional()
  @Matches(UUID_FORMAT)
  creatorId?: string;

  @IsOptional()
  @IsIn(TASK_SORT_FIELDS)
  sortBy: string = 'createdAt';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'desc';
}
