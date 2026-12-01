import { Injectable, NotFoundException } from '@nestjs/common';

import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';

const hotelSelect = {
  id: true,
  name: true,
  slug: true,
  isActive: true,
  deletedAt: true,
} satisfies Prisma.HotelSelect;

@Injectable()
export class HotelsService {
  constructor(private readonly prisma: PrismaService) {}

  private accessibleWhere(user: AuthenticatedUser): Prisma.HotelWhereInput {
    if (user.platformRole === 'SUPER_ADMIN') {
      return {};
    }

    return {
      isActive: true,
      deletedAt: null,
      memberships: {
        some: {
          userId: user.id,
          isActive: true,
          role: 'ADMIN',
        },
      },
    };
  }

  async list(user: AuthenticatedUser, cursor?: string) {
    const pageSize = 20;

    const rows = await this.prisma.hotel.findMany({
      where: {
        AND: [this.accessibleWhere(user), cursor ? { id: { gt: cursor } } : {}],
      },
      select: hotelSelect,
      orderBy: { id: 'asc' },
      take: pageSize + 1,
    });

    const hasMore = rows.length > pageSize;
    const items = rows.slice(0, pageSize);

    return {
      items,
      nextCursor: hasMore ? items[items.length - 1].id : null,
    };
  }

  async getOne(user: AuthenticatedUser, hotelId: string) {
    const hotel = await this.prisma.hotel.findFirst({
      where: {
        AND: [{ id: hotelId }, this.accessibleWhere(user)],
      },
      select: hotelSelect,
    });

    if (!hotel) {
      throw new NotFoundException('Hotel not found');
    }

    return hotel;
  }
}
