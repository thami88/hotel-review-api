import { Module } from '@nestjs/common';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { DatabaseModule } from '../../database/database.module.js';
import {
  GuestReviewsController,
  ReviewInvitationsController,
} from './review-collection.controller.js';
import { ReviewCollectionService } from './review-collection.service.js';

@Module({
  imports: [
    DatabaseModule,
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 60,
      },
    ]),
  ],
  controllers: [ReviewInvitationsController, GuestReviewsController],
  providers: [ReviewCollectionService, ThrottlerGuard],
})
export class ReviewCollectionModule {}
