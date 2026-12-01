import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { fromNodeHeaders } from 'better-auth/node';
import { isUUID } from 'class-validator';

import { PrismaService } from '../../database/prisma.service.js';
import { AuthService } from './auth.service.js';
import {
  HOTEL_ACCESS,
  PUBLIC_ROUTE,
  SUPER_ADMIN_ONLY,
} from './auth.decorators.js';
import type { AuthenticatedRequest } from './auth.types.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];

    const isPublic = this.reflector.getAllAndOverride<boolean>(
      PUBLIC_ROUTE,
      targets,
    );

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    // Protect cookie-authenticated application mutations.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const allowedOrigin = this.config.getOrThrow<string>('WEB_ORIGIN');

      if (request.headers.origin !== allowedOrigin) {
        throw new ForbiddenException('Invalid request origin');
      }
    }

    const session = await this.auth.instance.api.getSession({
      headers: fromNodeHeaders(request.headers),
    });

    if (!session) {
      throw new UnauthorizedException('Sign in required');
    }

    // Always read current account status and role.
    const user = await this.prisma.user.findFirst({
      where: {
        id: session.user.id,
        isActive: true,
        deletedAt: null,
      },
      select: {
        id: true,
        email: true,
        name: true,
        platformRole: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('Account unavailable');
    }

    request.authUser = user;

    const superAdminOnly = this.reflector.getAllAndOverride<boolean>(
      SUPER_ADMIN_ONLY,
      targets,
    );

    if (superAdminOnly && user.platformRole !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Super admin access required');
    }

    const requiresHotel = this.reflector.getAllAndOverride<boolean>(
      HOTEL_ACCESS,
      targets,
    );

    if (!requiresHotel) {
      return true;
    }

    const hotelId = request.params.hotelId;

    if (typeof hotelId !== 'string' || !isUUID(hotelId)) {
      throw new BadRequestException('Invalid hotel ID');
    }

    const hotel = await this.prisma.hotel.findUnique({
      where: { id: hotelId },
      select: {
        id: true,
        isActive: true,
        deletedAt: true,
      },
    });

    if (!hotel) {
      throw new NotFoundException('Hotel not found');
    }

    // Super admins may inspect suspended/deleted hotels.
    if (user.platformRole === 'SUPER_ADMIN') {
      return true;
    }

    const membership = await this.prisma.hotelMembership.findFirst({
      where: {
        hotelId,
        userId: user.id,
        isActive: true,
        role: 'ADMIN',
      },
      select: { id: true },
    });

    if (!membership || !hotel.isActive || hotel.deletedAt !== null) {
      throw new ForbiddenException('Hotel access denied');
    }

    return true;
  }
}
