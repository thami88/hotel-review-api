import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Min,
} from 'class-validator';

export class ReviewPageDto {
  @IsOptional()
  @IsUUID()
  cursor?: string;
}

export class ListReviewsDto extends ReviewPageDto {
  @IsIn(['active', 'published', 'hidden', 'deleted'])
  status: 'active' | 'published' | 'hidden' | 'deleted' = 'active';
}

export enum ModerationAction {
  HIDE = 'HIDE',
  UNHIDE = 'UNHIDE',
  DELETE = 'DELETE',
  RESTORE = 'RESTORE',
}

export class ModerateReviewDto {
  @IsEnum(ModerationAction)
  action!: ModerationAction;

  @IsInt()
  @Min(1)
  expectedVersion!: number;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(3, 1000)
  reason!: string;
}