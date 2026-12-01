import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import {
  ListReviewsDto,
  ModerateReviewDto,
  ModerationAction,
} from './reviews.dto.js';

const PAGE_SIZE = 20;

const reviewSelect = {
  id: true,
  displayName: true,
  rating: true,
  comment: true,
  visibility: true,
  version: true,
  createdAt: true,
  deletedAt: true,
  deletedBy: true,
  deleteReason: true,
} satisfies Prisma.ReviewSelect;

const auditActions: Record<ModerationAction, string> = {
  HIDE: 'REVIEW_HIDDEN',
  UNHIDE: 'REVIEW_UNHIDDEN',
  DELETE: 'REVIEW_DELETED',
  RESTORE: 'REVIEW_RESTORED',
};

function moderationSnapshot(review: {
  visibility: string;
  version: number;
  deletedAt: Date | null;
  deletedBy: string | null;
  deleteReason: string | null;
}) {
  return {
    visibility: review.visibility,
    version: review.version,
    deletedAt: review.deletedAt?.toISOString() ?? null,
    deletedBy: review.deletedBy,
    deleteReason: review.deleteReason,
  };
}

function beforeCursor(cursor: { id: string; createdAt: Date } | null) {
  return cursor
    ? {
        OR: [
          { createdAt: { lt: cursor.createdAt } },
          {
            createdAt: cursor.createdAt,
            id: { lt: cursor.id },
          },
        ],
      }
    : {};
}

function page<T extends { id: string }>(rows: T[]) {
  const items = rows.slice(0, PAGE_SIZE);

  return {
    items,
    nextCursor: rows.length > PAGE_SIZE ? items[items.length - 1].id : null,
  };
}

@Injectable()
export class ReviewsService {
  constructor(private readonly prisma: PrismaService) {}

  private async transaction<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        return await this.prisma.$transaction(operation, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
      } catch (error) {
        if (!(
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2034'
        )) {
          throw error;
        }
      }
    }

    throw new ServiceUnavailableException('Please retry your request');
  }

  private async assertHotelAccess(
    tx: Prisma.TransactionClient,
    hotelId: string,
    actor: AuthenticatedUser,
  ) {
    const user = await tx.user.findFirst({
      where: {
        id: actor.id,
        isActive: true,
        deletedAt: null,
      },
      select: {
        id: true,
        platformRole: true,
      },
    });

    if (!user) {
      throw new ForbiddenException('Account unavailable');
    }

    const hotel = await tx.hotel.findFirst({
      where: {
        id: hotelId,
        ...(user.platformRole === 'SUPER_ADMIN'
          ? {}
          : {
              isActive: true,
              deletedAt: null,
              memberships: {
                some: {
                  userId: user.id,
                  isActive: true,
                  role: 'ADMIN',
                },
              },
            }),
      },
      select: { id: true },
    });

    if (!hotel) {
      throw new ForbiddenException('Hotel access denied');
    }
  }

  async list(hotelId: string, actor: AuthenticatedUser, query: ListReviewsDto) {
    return this.transaction(async (tx) => {
      await this.assertHotelAccess(tx, hotelId, actor);

      const cursor = query.cursor
        ? await tx.review.findFirst({
            where: {
              id: query.cursor,
              hotelId,
            },
            select: { id: true, createdAt: true },
          })
        : null;

      if (query.cursor && !cursor) {
        throw new BadRequestException('Invalid cursor');
      }

      const statusFilter: Prisma.ReviewWhereInput =
        query.status === 'deleted'
          ? { deletedAt: { not: null } }
          : {
              deletedAt: null,
              ...(query.status === 'published'
                ? { visibility: 'PUBLISHED' }
                : query.status === 'hidden'
                  ? { visibility: 'HIDDEN' }
                  : {}),
            };

      const rows = await tx.review.findMany({
        where: {
          hotelId,
          ...statusFilter,
          ...beforeCursor(cursor),
        },
        select: reviewSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: PAGE_SIZE + 1,
      });

      return page(rows);
    });
  }

  async moderate(
    hotelId: string,
    reviewId: string,
    actor: AuthenticatedUser,
    input: ModerateReviewDto,
  ) {
    return this.transaction(async (tx) => {
      await this.assertHotelAccess(tx, hotelId, actor);

      const review = await tx.review.findFirst({
        where: {
          id: reviewId,
          hotelId,
        },
        select: reviewSelect,
      });

      if (!review) {
        throw new NotFoundException('Review not found');
      }

      if (review.version !== input.expectedVersion) {
        throw new ConflictException(
          'This review changed. Reload before trying again.',
        );
      }

      if (review.deletedAt && input.action !== ModerationAction.RESTORE) {
        throw new ConflictException(
          'Restore this review before changing its visibility',
        );
      }

      const data: Prisma.ReviewUpdateManyMutationInput = {
        version: { increment: 1 },
      };

      switch (input.action) {
        case ModerationAction.HIDE:
          if (review.visibility === 'HIDDEN') {
            throw new ConflictException('Review is already hidden');
          }
          data.visibility = 'HIDDEN';
          break;

        case ModerationAction.UNHIDE:
          if (review.visibility === 'PUBLISHED') {
            throw new ConflictException('Review is already published');
          }
          data.visibility = 'PUBLISHED';
          break;

        case ModerationAction.DELETE:
          data.deletedAt = new Date();
          data.deletedBy = actor.id;
          data.deleteReason = input.reason;
          break;

        case ModerationAction.RESTORE:
          if (!review.deletedAt) {
            throw new ConflictException('Review is not deleted');
          }
          data.deletedAt = null;
          data.deletedBy = null;
          data.deleteReason = null;
          data.visibility = 'HIDDEN';
          break;

        default:
          throw new BadRequestException('Invalid moderation action');
      }

      const changed = await tx.review.updateMany({
        where: {
          id: reviewId,
          hotelId,
          version: input.expectedVersion,
        },
        data,
      });

      if (changed.count !== 1) {
        throw new ConflictException(
          'This review changed. Reload before trying again.',
        );
      }

      const updated = await tx.review.findFirstOrThrow({
        where: {
          id: reviewId,
          hotelId,
        },
        select: reviewSelect,
      });

      await tx.auditEvent.create({
        data: {
          hotelId,
          actorType: 'USER',
          actorId: actor.id,
          action: auditActions[input.action],
          entityType: 'Review',
          entityId: reviewId,
          reason: input.reason,
          changes: {
            before: moderationSnapshot(review),
            after: moderationSnapshot(updated),
          },
        },
      });

      return updated;
    });
  }

  async history(
    hotelId: string,
    reviewId: string,
    actor: AuthenticatedUser,
    cursorId?: string,
  ) {
    return this.transaction(async (tx) => {
      await this.assertHotelAccess(tx, hotelId, actor);

      const review = await tx.review.findFirst({
        where: { id: reviewId, hotelId },
        select: { id: true },
      });

      if (!review) {
        throw new NotFoundException('Review not found');
      }

      const scope = {
        hotelId,
        entityType: 'Review',
        entityId: reviewId,
      };

      const cursor = cursorId
        ? await tx.auditEvent.findFirst({
            where: {
              ...scope,
              id: cursorId,
            },
            select: { id: true, createdAt: true },
          })
        : null;

      if (cursorId && !cursor) {
        throw new BadRequestException('Invalid cursor');
      }

      const rows = await tx.auditEvent.findMany({
        where: {
          ...scope,
          ...beforeCursor(cursor),
        },
        select: {
          id: true,
          actorType: true,
          actorId: true,
          action: true,
          reason: true,
          changes: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: PAGE_SIZE + 1,
      });

      return page(rows);
    });
  }
}
