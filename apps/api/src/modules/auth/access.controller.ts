import { Controller, Get, Param, Req } from '@nestjs/common';

import { RequireHotelAccess, RequireSuperAdmin } from './auth.decorators.js';
import type { AuthenticatedRequest } from './auth.types.js';

@Controller()
export class AccessController {
  @Get('me')
  getMe(@Req() request: AuthenticatedRequest) {
    return request.authUser;
  }

  @Get('hotels/:hotelId/access')
  @RequireHotelAccess()
  checkHotelAccess(@Param('hotelId') hotelId: string) {
    return {
      hotelId,
      allowed: true,
    };
  }

  @Get('admin/access')
  @RequireSuperAdmin()
  checkSuperAdminAccess() {
    return {
      allowed: true,
    };
  }
}
