import { Module } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

import { DatabaseModule } from '../../database/database.module.js';
import {
  AdminOnboardingController,
  InvitationAcceptanceController,
} from './onboarding.controller.js';
import { OnboardingService } from './onboarding.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [AdminOnboardingController, InvitationAcceptanceController],
  providers: [OnboardingService, ThrottlerGuard],
})
export class OnboardingModule {}
