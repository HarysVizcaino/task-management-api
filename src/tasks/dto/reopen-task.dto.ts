import { IsInt, IsNotEmpty, IsString, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class ReopenTaskDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedVersion: number;
}
