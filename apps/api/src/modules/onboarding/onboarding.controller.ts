import {
  Body,
  Controller,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';

import { Public, RequireSuperAdmin } from '../auth/auth.decorators.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';

import {
  AcceptNewAdministratorDto,
  CreateHotelDto,
  InvitationTokenDto,
  InviteAdministratorDto,
  RevokeAdminInvitationDto,
} from './onboarding.dto.js';
import { OnboardingService } from './onboarding.service.js';

@Controller('admin')
@RequireSuperAdmin()
@UseGuards(ThrottlerGuard)
export class AdminOnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  @Post('hotels')
  @Header('Cache-Control', 'private, no-store')
  createHotel(
    @Body() input: CreateHotelDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.onboarding.createHotel(input, request.authUser!);
  }

  @Post('hotels/:hotelId/invitations')
  @Header('Cache-Control', 'private, no-store')
  invite(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Body() input: InviteAdministratorDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.onboarding.inviteAdministrator(
      hotelId,
      input.adminEmail,
      request.authUser!,
    );
  }

  @Post('hotels/:hotelId/invitations/:invitationId/revoke')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  revoke(
    @Param('hotelId', ParseUUIDPipe) hotelId: string,
    @Param('invitationId', ParseUUIDPipe) invitationId: string,
    @Body() input: RevokeAdminInvitationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.onboarding.revokeInvitation(
      hotelId,
      invitationId,
      input.reason,
      request.authUser!,
    );
  }
}

@Controller('admin-invitations')
@UseGuards(ThrottlerGuard)
export class InvitationAcceptanceController {
  constructor(private readonly onboarding: OnboardingService) {}

  @Post('resolve')
  @Public()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  resolve(@Body() input: InvitationTokenDto) {
    return this.onboarding.resolveInvitation(input.token);
  }

  @Post('accept-new')
  @Public()
  @HttpCode(200)
  @Throttle({
    default: {
      limit: 5,
      ttl: 60_000,
    },
  })
  @Header('Cache-Control', 'no-store')
  acceptNew(@Body() input: AcceptNewAdministratorDto) {
    return this.onboarding.acceptNewAdministrator(input);
  }

  @Post('accept-existing')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  acceptExisting(
    @Body() input: InvitationTokenDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.onboarding.acceptExistingAdministrator(
      input.token,
      request.authUser!,
    );
  }
}
