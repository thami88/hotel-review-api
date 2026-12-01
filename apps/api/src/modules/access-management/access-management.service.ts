import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { setTimeout as delay } from 'node:timers/promises';

import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';

import {
  ChangeMembershipAccessDto,
  InvitationListStatus,
  ListAdminInvitationsDto,
  ManagementPageDto,
  MembershipAccessAction,
} from './access-management.dto.js';

const PAGE_SIZE = 20;

const membershipSelect = {
  id: true,
  hotelId: true,
  role: true,
  isActive: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      platformRole: true,
      isActive: true,
      deletedAt: true,
    },
  },
} satisfies Prisma.HotelMembershipSelect;

type PageAnchor = {
  id: string;
  createdAt: Date;
};

function olderThan(anchor: PageAnchor | null) {
  if (!anchor) return {};

  return {
    OR: [
      { createdAt: { lt: anchor.createdAt } },
      {
        createdAt: anchor.createdAt,
        id: { lt: anchor.id },
      },
    ],
  };
}

function paginate<T extends { id: string }>(rows: T[]) {
  const items = rows.slice(0, PAGE_SIZE);

  return {
    items,
    nextCursor: rows.length > PAGE_SIZE ? items[items.length - 1]!.id : null,
  };
}

@Injectable()
export class AccessManagementService {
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
        const retryable =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2034';

        if (!retryable) throw error;

        if (attempt < 3) {
          await delay(25 * 2 ** attempt);
        }
      }
    }

    throw new ConflictException(
      'Access changed concurrently. Reload and try again.',
    );
  }

  private async assertSuperAdminAndHotel(
    tx: Prisma.TransactionClient,
    actorId: string,
    hotelId: string,
  ) {
    const actor = await tx.user.findUnique({
      where: { id: actorId },
      select: {
        platformRole: true,
        isActive: true,
        deletedAt: true,
      },
    });

    if (
      !actor ||
      !actor.isActive ||
      actor.deletedAt !== null ||
      actor.platformRole !== 'SUPER_ADMIN'
    ) {
      throw new ForbiddenException('Super administrator access required.');
    }

    const hotel = await tx.hotel.findUnique({
      where: { id: hotelId },
      select: {
        id: true,
        isActive: true,
        deletedAt: true,
      },
    });

    if (!hotel) {
      throw new NotFoundException('Hotel not found.');
    }

    return hotel;
  }

  async listMembers(
    actorId: string,
    hotelId: string,
    query: ManagementPageDto,
  ) {
    return this.transaction(async (tx) => {
      await this.assertSuperAdminAndHotel(tx, actorId, hotelId);

      const anchor = query.cursor
        ? await tx.hotelMembership.findFirst({
            where: {
              id: query.cursor,
              hotelId,
            },
            select: {
              id: true,
              createdAt: true,
            },
          })
        : null;

      if (query.cursor && !anchor) {
        throw new BadRequestException('Invalid membership cursor.');
      }

      const rows = await tx.hotelMembership.findMany({
        where: {
          hotelId,
          ...olderThan(anchor),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: PAGE_SIZE + 1,
        select: membershipSelect,
      });

      return paginate(rows);
    });
  }

  async listInvitations(
    actorId: string,
    hotelId: string,
    query: ListAdminInvitationsDto,
  ) {
    return this.transaction(async (tx) => {
      await this.assertSuperAdminAndHotel(tx, actorId, hotelId);

      const anchor = query.cursor
        ? await tx.adminInvitation.findFirst({
            where: {
              id: query.cursor,
              hotelId,
            },
            select: {
              id: true,
              createdAt: true,
            },
          })
        : null;

      if (query.cursor && !anchor) {
        throw new BadRequestException('Invalid invitation cursor.');
      }

      const outstanding = query.status !== InvitationListStatus.ALL;

      const rows = await tx.adminInvitation.findMany({
        where: {
          hotelId,
          ...(outstanding ? { acceptedAt: null, revokedAt: null } : {}),
          ...olderThan(anchor),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: PAGE_SIZE + 1,
        select: {
          id: true,
          email: true,
          createdAt: true,
          expiresAt: true,
          acceptedAt: true,
          revokedAt: true,
        },
      });

      const now = Date.now();

      return paginate(
        rows.map((invitation) => ({
          ...invitation,
          status: invitation.acceptedAt
            ? 'ACCEPTED'
            : invitation.revokedAt
              ? 'REVOKED'
              : invitation.expiresAt.getTime() <= now
                ? 'EXPIRED'
                : 'PENDING',
        })),
      );
    });
  }

  async changeMembershipAccess(
    actorId: string,
    hotelId: string,
    membershipId: string,
    dto: ChangeMembershipAccessDto,
  ) {
    return this.transaction(async (tx) => {
      const hotel = await this.assertSuperAdminAndHotel(tx, actorId, hotelId);

      const membership = await tx.hotelMembership.findFirst({
        where: {
          id: membershipId,
          hotelId,
        },
        select: membershipSelect,
      });

      if (!membership) {
        throw new NotFoundException('Membership not found.');
      }

      // A hotel membership does not control global super-admin powers.
      if (membership.user.platformRole === 'SUPER_ADMIN') {
        throw new ForbiddenException(
          'This account has global super administrator access. ' +
            'Manage its platform role separately.',
        );
      }

      if (membership.version !== dto.expectedVersion) {
        throw new ConflictException(
          'This membership has changed. Reload before continuing.',
        );
      }

      const nextActive = dto.action === MembershipAccessAction.RESTORE;

      if (membership.isActive === nextActive) {
        throw new ConflictException(
          nextActive
            ? 'This membership is already active.'
            : 'This membership is already disabled.',
        );
      }

      if (nextActive) {
        if (!hotel.isActive || hotel.deletedAt !== null) {
          throw new ConflictException(
            'Access cannot be restored for an inactive hotel.',
          );
        }

        if (!membership.user.isActive || membership.user.deletedAt !== null) {
          throw new ConflictException(
            'The user account must be active before restoring access.',
          );
        }
      }

      const updated = await tx.hotelMembership.updateMany({
        where: {
          id: membershipId,
          hotelId,
          version: dto.expectedVersion,
          isActive: membership.isActive,
        },
        data: {
          isActive: nextActive,
          version: { increment: 1 },
        },
      });

      if (updated.count !== 1) {
        throw new ConflictException(
          'This membership has changed. Reload before continuing.',
        );
      }

      const now = new Date();
      let revokedInvitationCount = 0;

      if (!nextActive) {
        const pendingWhere = {
          hotelId,
          acceptedAt: null,
          revokedAt: null,
          OR: [
            { targetUserId: membership.user.id },
            {
              email: {
                equals: membership.user.email,
                mode: 'insensitive',
              },
            },
          ],
        } satisfies Prisma.AdminInvitationWhereInput;

        const invitations = await tx.adminInvitation.findMany({
          where: pendingWhere,
          select: { id: true },
        });

        if (invitations.length > 0) {
          const revoked = await tx.adminInvitation.updateMany({
            where: {
              ...pendingWhere,
              id: {
                in: invitations.map((invitation) => invitation.id),
              },
            },
            data: {
              revokedAt: now,
              revokedBy: actorId,
              revokeReason: dto.reason,
            },
          });

          if (revoked.count !== invitations.length) {
            throw new ConflictException(
              'An invitation changed. Reload and try again.',
            );
          }

          revokedInvitationCount = revoked.count;

          await tx.auditEvent.createMany({
            data: invitations.map((invitation) => ({
              hotelId,
              actorType: 'USER' as const,
              actorId,
              action: 'ADMIN_INVITATION_REVOKED',
              entityType: 'AdminInvitation',
              entityId: invitation.id,
              reason: dto.reason,
              changes: {
                cause: 'MEMBERSHIP_DISABLED',
                membershipId,
                revokedAt: now.toISOString(),
              },
            })),
          });
        }
      }

      await tx.auditEvent.create({
        data: {
          hotelId,
          actorType: 'USER',
          actorId,
          action: nextActive ? 'MEMBERSHIP_REACTIVATED' : 'MEMBERSHIP_DISABLED',
          entityType: 'HotelMembership',
          entityId: membership.id,
          reason: dto.reason,
          changes: {
            userId: membership.user.id,
            before: {
              isActive: membership.isActive,
              version: membership.version,
            },
            after: {
              isActive: nextActive,
              version: membership.version + 1,
            },
            revokedInvitationCount,
          },
        },
      });

      const updatedMembership = await tx.hotelMembership.findUniqueOrThrow({
        where: { id: membership.id },
        select: membershipSelect,
      });

      return {
        membership: updatedMembership,
        revokedInvitationCount,
      };
    });
  }
}
