import { Module } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

import { DatabaseModule } from '../../database/database.module.js';
import { PublicReviewsController } from './public-reviews.controller.js';
import { PublicReviewsService } from './public-reviews.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [PublicReviewsController],
  providers: [PublicReviewsService, ThrottlerGuard],
})
export class PublicApiModule {}
