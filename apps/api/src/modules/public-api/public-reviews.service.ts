import { Injectable, NotFoundException } from '@nestjs/common';

import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import { PublicReviewsQueryDto } from './public-reviews.dto.js';
import { decodeReviewCursor, encodeReviewCursor } from './review-cursor.js';

function publishedReviewsWhere(hotelId: string): Prisma.ReviewWhereInput {
  return {
    hotelId,
    visibility: 'PUBLISHED',
    deletedAt: null,
    hotel: {
      isActive: true,
      deletedAt: null,
    },
  };
}

@Injectable()
export class PublicReviewsService {
  constructor(private readonly prisma: PrismaService) {}

  private async findPublicHotel(tx: Prisma.TransactionClient, hotelId: string) {
    const hotel = await tx.hotel.findFirst({
      where: {
        id: hotelId,
        isActive: true,
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
      },
    });

    if (!hotel) {
      throw new NotFoundException('Hotel not found');
    }

    return hotel;
  }

  private async buildSummary(tx: Prisma.TransactionClient, hotelId: string) {
    const groups = await tx.review.groupBy({
      by: ['rating'],
      where: publishedReviewsWhere(hotelId),
      _count: {
        _all: true,
      },
    });

    const reviewCount = groups.reduce(
      (total, group) => total + group._count._all,
      0,
    );

    const ratingTotal = groups.reduce(
      (total, group) => total + group.rating * group._count._all,
      0,
    );

    const ratingDistribution = [1, 2, 3, 4, 5].map((rating) => ({
      rating,
      count: groups.find((group) => group.rating === rating)?._count._all ?? 0,
    }));

    return {
      averageRating:
        reviewCount === 0
          ? null
          : Number((ratingTotal / reviewCount).toFixed(2)),
      reviewCount,
      ratingDistribution,
    };
  }

  async list(hotelId: string, query: PublicReviewsQueryDto) {
    const cursor = decodeReviewCursor(query.cursor, hotelId);

    return this.prisma.$transaction(
      async (tx) => {
        const hotel = await this.findPublicHotel(tx, hotelId);

        const rows = await tx.review.findMany({
          where: {
            ...publishedReviewsWhere(hotelId),

            ...(cursor
              ? {
                  OR: [
                    {
                      createdAt: {
                        lt: cursor.createdAt,
                      },
                    },
                    {
                      createdAt: cursor.createdAt,
                      id: { lt: cursor.id },
                    },
                  ],
                }
              : {}),
          },
          select: {
            id: true,
            displayName: true,
            rating: true,
            comment: true,
            createdAt: true,
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: query.limit + 1,
        });

        // Calculated over ALL qualifying reviews,
        // not just the current page.
        const summary = await this.buildSummary(tx, hotelId);

        const items = rows.slice(0, query.limit);
        const hasMore = rows.length > query.limit;

        return {
          hotel,
          summary,
          items,
          nextCursor: hasMore
            ? encodeReviewCursor(hotelId, items[items.length - 1])
            : null,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );
  }

  async ratingSummary(hotelId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const hotel = await this.findPublicHotel(tx, hotelId);
        const summary = await this.buildSummary(tx, hotelId);

        return {
          hotel,
          summary,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );
  }
}
