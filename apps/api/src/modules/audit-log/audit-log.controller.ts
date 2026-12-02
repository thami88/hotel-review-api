import {
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

import type { AuthenticatedRequest } from '../auth/auth.types.js';

import { AuditLogQueryDto } from './audit-log.dto.js';
import { AuditLogService } from './audit-log.service.js';

@Controller('hotels/:hotelId/audit-events')
@UseGuards(ThrottlerGuard)
export class AuditLogController {
  constructor(private readonly auditLog: AuditLogService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(
    @Req() request: AuthenticatedRequest,
    @Param('hotelId', new ParseUUIDPipe()) hotelId: string,
    @Query() query: AuditLogQueryDto,
  ) {
    if (!request.authUser) {
      throw new UnauthorizedException();
    }

    return this.auditLog.list(request.authUser.id, hotelId, query);
  }
}
