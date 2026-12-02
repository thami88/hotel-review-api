import {
  IsDateString,
  IsIn,
  IsOptional,
  IsUUID,
  Matches,
} from 'class-validator';

export class AuditLogQueryDto {
  @IsOptional()
  @IsUUID()
  cursor?: string;

  @IsOptional()
  @IsIn([
    'Hotel',
    'User',
    'HotelMembership',
    'Review',
    'ReviewInvitation',
    'AdminInvitation',
  ])
  entityType?: string;

  @IsOptional()
  @IsIn(['USER', 'GUEST', 'SYSTEM'])
  actorType?: 'USER' | 'GUEST' | 'SYSTEM';

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  from?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  to?: string;
}
