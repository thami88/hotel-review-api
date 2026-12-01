import { IsOptional, IsUUID } from 'class-validator';

export class ListHotelsDto {
  @IsOptional()
  @IsUUID()
  cursor?: string;
}
