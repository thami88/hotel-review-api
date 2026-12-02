import { Module } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

import { DatabaseModule } from '../../database/database.module.js';
import { AuditLogController } from './audit-log.controller.js';
import { AuditLogService } from './audit-log.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [AuditLogController],
  providers: [AuditLogService, ThrottlerGuard],
})
export class AuditLogModule {}
