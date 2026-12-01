import { Module } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

import { DatabaseModule } from '../../database/database.module.js';
import {
  GuestReviewsController,
  ReviewInvitationsController,
} from './review-collection.controller.js';
import { ReviewCollectionService } from './review-collection.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [ReviewInvitationsController, GuestReviewsController],
  providers: [ReviewCollectionService, ThrottlerGuard],
})
export class ReviewCollectionModule {}
