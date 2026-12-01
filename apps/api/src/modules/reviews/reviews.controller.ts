import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';

import { RequireHotelAccess } from '../auth/auth.decorators.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import {
  ListReviewsDto,
  ModerateReviewDto,
  ReviewPageDto,
} from './reviews.dto.js';
import { ReviewsService } from './reviews.service.js';

@Controller('hotels/:hotelId/reviews')
@RequireHotelAccess()
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Req() request: AuthenticatedRequest,
    @Query() query: ListReviewsDto,
  ) {
    return this.reviews.list(hotelId, request.authUser!, query);
  }

  @Post(':reviewId/moderation')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  moderate(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('reviewId', ParseUUIDPipe) reviewId: string,
    @Req() request: AuthenticatedRequest,
    @Body() input: ModerateReviewDto,
  ) {
    return this.reviews.moderate(hotelId, reviewId, request.authUser!, input);
  }

  @Get(':reviewId/history')
  @Header('Cache-Control', 'private, no-store')
  history(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('reviewId', ParseUUIDPipe) reviewId: string,
    @Req() request: AuthenticatedRequest,
    @Query() query: ReviewPageDto,
  ) {
    return this.reviews.history(
      hotelId,
      reviewId,
      request.authUser!,
      query.cursor,
    );
  }
}
