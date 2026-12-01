import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Min,
} from 'class-validator';

export class ManagementPageDto {
  @IsOptional()
  @IsUUID()
  cursor?: string;
}

export enum InvitationListStatus {
  OUTSTANDING = 'OUTSTANDING',
  ALL = 'ALL',
}

export class ListAdminInvitationsDto extends ManagementPageDto {
  @IsOptional()
  @IsEnum(InvitationListStatus)
  status?: InvitationListStatus;
}

export enum MembershipAccessAction {
  DISABLE = 'DISABLE',
  RESTORE = 'RESTORE',
}

export class ChangeMembershipAccessDto {
  @IsEnum(MembershipAccessAction)
  action!: MembershipAccessAction;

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
