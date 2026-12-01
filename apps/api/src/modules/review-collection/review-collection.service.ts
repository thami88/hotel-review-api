import { createHash, randomBytes } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import QRCode from 'qrcode';

import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { SubmitReviewDto } from './review-collection.dto.js';

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class ReviewCollectionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private async transaction<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        return await this.prisma.$transaction(operation, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
      } catch (error) {
        const retryable =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2034';

        if (!retryable) {
          throw error;
        }
      }
    }

    throw new ServiceUnavailableException('Please retry your request');
  }

  async createInvitation(hotelId: string, actor: AuthenticatedUser) {
    const token = randomBytes(32).toString('base64url');
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

    const url = new URL('/r', this.config.getOrThrow<string>('WEB_ORIGIN'));

    url.hash = `token=${token}`;

    const reviewUrl = url.toString();

    // Generate before committing the invitation.
    const qrDataUrl = await QRCode.toDataURL(reviewUrl, {
      width: 320,
      margin: 4,
      errorCorrectionLevel: 'M',
    });

    const invitation = await this.transaction(async (tx) => {
      // Re-check permissions inside the business operation.
      const currentUser = await tx.user.findFirst({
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

      if (!currentUser) {
        throw new ForbiddenException('Account unavailable');
      }

      const hotel = await tx.hotel.findFirst({
        where: {
          id: hotelId,
          isActive: true,
          deletedAt: null,
          ...(currentUser.platformRole === 'SUPER_ADMIN'
            ? {}
            : {
                memberships: {
                  some: {
                    userId: currentUser.id,
                    isActive: true,
                    role: 'ADMIN',
                  },
                },
              }),
        },
        select: { id: true },
      });

      if (!hotel) {
        throw new ForbiddenException('Cannot issue invitations for this hotel');
      }

      const created = await tx.reviewInvitation.create({
        data: {
          hotelId,
          tokenHash,
          expiresAt,
        },
      });

      await tx.auditEvent.create({
        data: {
          hotelId,
          actorType: 'USER',
          actorId: currentUser.id,
          action: 'INVITATION_CREATED',
          entityType: 'ReviewInvitation',
          entityId: created.id,
          changes: {
            expiresAt: expiresAt.toISOString(),
          },
        },
      });

      return created;
    });

    return {
      id: invitation.id,
      reviewUrl,
      qrDataUrl,
      expiresAt: invitation.expiresAt,
    };
  }

  async resolveInvitation(token: string) {
    const invitation = await this.prisma.reviewInvitation.findUnique({
      where: { tokenHash: hashToken(token) },
      select: {
        expiresAt: true,
        usedAt: true,
        revokedAt: true,
        hotel: {
          select: {
            name: true,
            isActive: true,
            deletedAt: true,
          },
        },
      },
    });

    if (!invitation) {
      throw new GoneException('Review link unavailable');
    }

    // A previously completed submission can still show a receipt.
    if (invitation.usedAt) {
      return { state: 'USED' as const };
    }

    if (
      invitation.revokedAt ||
      invitation.expiresAt <= new Date() ||
      !invitation.hotel.isActive ||
      invitation.hotel.deletedAt
    ) {
      throw new GoneException('Review link unavailable');
    }

    return {
      state: 'READY' as const,
      hotelName: invitation.hotel.name,
    };
  }

  async submitReview(input: SubmitReviewDto) {
    const tokenHash = hashToken(input.token);

    return this.transaction(async (tx) => {
      const invitation = await tx.reviewInvitation.findUnique({
        where: { tokenHash },
        include: {
          review: true,
        },
      });

      if (!invitation) {
        throw new GoneException('Review link unavailable');
      }

      if (invitation.review) {
        const existing = invitation.review;

        const sameSubmission =
          existing.submissionKey === input.submissionKey &&
          existing.displayName === input.displayName &&
          existing.rating === input.rating &&
          existing.comment === input.comment;

        if (sameSubmission) {
          return { accepted: true };
        }

        throw new ConflictException('This invitation already has a review');
      }

      const now = new Date();

      // Claim the invitation only if it is still usable.
      const claimed = await tx.reviewInvitation.updateMany({
        where: {
          id: invitation.id,
          tokenHash,
          usedAt: null,
          revokedAt: null,
          expiresAt: { gt: now },
          hotel: {
            isActive: true,
            deletedAt: null,
          },
        },
        data: {
          usedAt: now,
        },
      });

      if (claimed.count !== 1) {
        throw new GoneException('Review link unavailable');
      }

      const review = await tx.review.create({
        data: {
          hotelId: invitation.hotelId,
          invitationId: invitation.id,
          submissionKey: input.submissionKey,
          displayName: input.displayName,
          rating: input.rating,
          comment: input.comment,
          visibility: 'PUBLISHED',
        },
      });

      await tx.auditEvent.create({
        data: {
          hotelId: invitation.hotelId,
          actorType: 'GUEST',
          action: 'INVITATION_USED',
          entityType: 'ReviewInvitation',
          entityId: invitation.id,
          changes: {
            reviewId: review.id,
          },
        },
      });

      await tx.auditEvent.create({
        data: {
          hotelId: invitation.hotelId,
          actorType: 'GUEST',
          action: 'REVIEW_SUBMITTED',
          entityType: 'Review',
          entityId: review.id,
          changes: {
            invitationId: invitation.id,
            rating: review.rating,
            visibility: review.visibility,
          },
        },
      });

      return { accepted: true };
    });
  }
}
