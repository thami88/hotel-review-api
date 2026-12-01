import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length, Matches, MaxLength } from 'class-validator';

function trim({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

function normalizeEmail({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim().toLowerCase() : value;
}

export class InviteAdministratorDto {
  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(320)
  adminEmail!: string;
}

export class CreateHotelDto extends InviteAdministratorDto {
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  name!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @Length(3, 100)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug!: string;
}

export class InvitationTokenDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  token!: string;
}

export class AcceptNewAdministratorDto extends InvitationTokenDto {
  @Transform(trim)
  @IsString()
  @Length(1, 150)
  name!: string;

  @IsString()
  @Length(12, 128)
  password!: string;
}

export class RevokeAdminInvitationDto {
  @Transform(trim)
  @IsString()
  @Length(3, 1000)
  reason!: string;
}
