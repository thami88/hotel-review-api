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
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

import type { AuthenticatedRequest } from '../auth/auth.types.js';

import {
  ChangeMembershipAccessDto,
  ListAdminInvitationsDto,
  ManagementPageDto,
} from './access-management.dto.js';
import { AccessManagementService } from './access-management.service.js';

@Controller('admin/hotels/:hotelId')
@UseGuards(ThrottlerGuard)
export class AccessManagementController {
  constructor(private readonly accessManagement: AccessManagementService) {}

  private actorId(request: AuthenticatedRequest): string {
    if (!request.authUser) {
      throw new UnauthorizedException();
    }

    return request.authUser.id;
  }

  @Get('members')
  @Header('Cache-Control', 'private, no-store')
  listMembers(
    @Req() request: AuthenticatedRequest,
    @Param('hotelId', new ParseUUIDPipe()) hotelId: string,
    @Query() query: ManagementPageDto,
  ) {
    return this.accessManagement.listMembers(
      this.actorId(request),
      hotelId,
      query,
    );
  }

  @Get('invitations')
  @Header('Cache-Control', 'private, no-store')
  listInvitations(
    @Req() request: AuthenticatedRequest,
    @Param('hotelId', new ParseUUIDPipe()) hotelId: string,
    @Query() query: ListAdminInvitationsDto,
  ) {
    return this.accessManagement.listInvitations(
      this.actorId(request),
      hotelId,
      query,
    );
  }

  @Post('members/:membershipId/access')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  changeMembershipAccess(
    @Req() request: AuthenticatedRequest,
    @Param('hotelId', new ParseUUIDPipe()) hotelId: string,
    @Param('membershipId', new ParseUUIDPipe())
    membershipId: string,
    @Body() dto: ChangeMembershipAccessDto,
  ) {
    return this.accessManagement.changeMembershipAccess(
      this.actorId(request),
      hotelId,
      membershipId,
      dto,
    );
  }
}
