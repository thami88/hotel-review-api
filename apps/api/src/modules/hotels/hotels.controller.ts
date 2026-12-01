import { Controller, Get, Header, Param, Query, Req } from '@nestjs/common';

import { RequireHotelAccess } from '../auth/auth.decorators.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { HotelsService } from './hotels.service.js';
import { ListHotelsDto } from './list-hotels.dto.js';

@Controller('hotels')
export class HotelsController {
  constructor(private readonly hotels: HotelsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@Req() request: AuthenticatedRequest, @Query() query: ListHotelsDto) {
    return this.hotels.list(request.authUser!, query.cursor);
  }

  @Get(':hotelId')
  @RequireHotelAccess()
  @Header('Cache-Control', 'private, no-store')
  getOne(
    @Req() request: AuthenticatedRequest,
    @Param('hotelId') hotelId: string,
  ) {
    return this.hotels.getOne(request.authUser!, hotelId);
  }
}
