import {
  Body,
  Controller,
  Header,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';

import { Public, RequireHotelAccess } from '../auth/auth.decorators.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';

import {
  ResolveInvitationDto,
  SubmitReviewDto,
} from './review-collection.dto.js';
import { ReviewCollectionService } from './review-collection.service.js';

@Controller('hotels/:hotelId/review-invitations')
@RequireHotelAccess()
@UseGuards(ThrottlerGuard)
export class ReviewInvitationsController {
  constructor(private readonly collection: ReviewCollectionService) {}

  @Post()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Header('Cache-Control', 'private, no-store')
  create(
    @Param('hotelId') hotelId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.collection.createInvitation(hotelId, request.authUser!);
  }
}

@Controller('guest')
@Public()
@UseGuards(ThrottlerGuard)
export class GuestReviewsController {
  constructor(private readonly collection: ReviewCollectionService) {}

  @Post('invitations/resolve')
  @HttpCode(200)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  resolve(@Body() input: ResolveInvitationDto) {
    return this.collection.resolveInvitation(input.token);
  }

  @Post('reviews')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  submit(@Body() input: SubmitReviewDto) {
    return this.collection.submitReview(input);
  }
}
