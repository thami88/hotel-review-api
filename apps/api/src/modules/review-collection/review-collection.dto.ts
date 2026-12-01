import { Transform } from 'class-transformer';
import {
  IsInt,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';

function trimString({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

export class ResolveInvitationDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  token!: string;
}

export class SubmitReviewDto extends ResolveInvitationDto {
  @IsUUID('4')
  submissionKey!: string;

  @Transform(trimString)
  @IsString()
  @Length(1, 100)
  displayName!: string;

  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @Transform(trimString)
  @IsString()
  @Length(1, 5000)
  comment!: string;
}
