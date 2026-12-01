import {
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';

import { Public } from '../auth/auth.decorators.js';
import { PublicReviewsQueryDto } from './public-reviews.dto.js';
import { PublicReviewsService } from './public-reviews.service.js';

@Controller('public/hotels/:hotelId')
@Public()
@UseGuards(ThrottlerGuard)
@Throttle({
  default: {
    limit: 60,
    ttl: 60_000,
  },
})
export class PublicReviewsController {
  constructor(private readonly reviews: PublicReviewsService) {}

  @Get('reviews')
  @Header('Cache-Control', 'no-store')
  list(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Query() query: PublicReviewsQueryDto,
  ) {
    return this.reviews.list(hotelId, query);
  }

  @Get('rating-summary')
  @Header('Cache-Control', 'no-store')
  summary(@Param('hotelId', ParseUUIDPipe) hotelId: string) {
    return this.reviews.ratingSummary(hotelId);
  }
}
