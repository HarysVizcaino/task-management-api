import { IsEnum, IsOptional } from 'class-validator';
import { PaginationDto } from '../../common/pagination/pagination.dto';
import { TaskStatus } from '../enums/task-status.enum';

export class MyQueueQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;
}
