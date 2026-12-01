import { Module } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

import { DatabaseModule } from '../../database/database.module.js';
import { AccessManagementController } from './access-management.controller.js';
import { AccessManagementService } from './access-management.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [AccessManagementController],
  providers: [AccessManagementService, ThrottlerGuard],
})
export class AccessManagementModule {}
