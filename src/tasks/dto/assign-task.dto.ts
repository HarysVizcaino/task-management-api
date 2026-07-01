import { IsInt, Matches, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { UUID_FORMAT } from '../../common/validation/uuid.constant';

export class AssignTaskDto {
  @Matches(UUID_FORMAT)
  assigneeId: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedVersion: number;
}
