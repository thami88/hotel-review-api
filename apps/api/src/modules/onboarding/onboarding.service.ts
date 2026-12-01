import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { hashPassword } from 'better-auth/crypto';

import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { AcceptNewAdministratorDto, CreateHotelDto } from './onboarding.dto.js';

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class OnboardingService {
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
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          if (error.code === 'P2034') {
            continue;
          }

          if (error.code === 'P2002') {
            throw new ConflictException(
              'A conflicting record already exists. Refresh and try again.',
            );
          }
        }

        throw error;
      }
    }

    throw new ServiceUnavailableException('Please retry your request');
  }

  private async assertSuperAdmin(
    tx: Prisma.TransactionClient,
    actor: AuthenticatedUser,
  ) {
    const user = await tx.user.findFirst({
      where: {
        id: actor.id,
        platformRole: 'SUPER_ADMIN',
        isActive: true,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (!user) {
      throw new ForbiddenException('Super admin access required');
    }
  }

  async createHotel(input: CreateHotelDto, actor: AuthenticatedUser) {
    return this.transaction(async (tx) => {
      await this.assertSuperAdmin(tx, actor);

      const hotel = await tx.hotel.create({
        data: {
          name: input.name,
          slug: input.slug,
        },
        select: {
          id: true,
          name: true,
          slug: true,
        },
      });

      await tx.auditEvent.create({
        data: {
          hotelId: hotel.id,
          actorType: 'USER',
          actorId: actor.id,
          action: 'HOTEL_CREATED',
          entityType: 'Hotel',
          entityId: hotel.id,
          changes: {
            name: hotel.name,
            slug: hotel.slug,
          },
        },
      });

      const invitation = await this.issueInvitation(
        tx,
        hotel.id,
        input.adminEmail,
        actor,
      );

      return { hotel, invitation };
    });
  }

  async inviteAdministrator(
    hotelId: string,
    email: string,
    actor: AuthenticatedUser,
  ) {
    return this.transaction(async (tx) => {
      await this.assertSuperAdmin(tx, actor);

      const hotel = await tx.hotel.findFirst({
        where: {
          id: hotelId,
          isActive: true,
          deletedAt: null,
        },
        select: {
          id: true,
          name: true,
          slug: true,
        },
      });

      if (!hotel) {
        throw new NotFoundException('Active hotel not found');
      }

      const invitation = await this.issueInvitation(tx, hotel.id, email, actor);

      return { hotel, invitation };
    });
  }

  private async issueInvitation(
    tx: Prisma.TransactionClient,
    hotelId: string,
    email: string,
    actor: AuthenticatedUser,
  ) {
    const existingUser = await tx.user.findFirst({
      where: {
        email: {
          equals: email,
          mode: 'insensitive',
        },
      },
    });

    if (existingUser && (!existingUser.isActive || existingUser.deletedAt)) {
      throw new ConflictException('This account is unavailable');
    }

    if (existingUser) {
      const membership = await tx.hotelMembership.findUnique({
        where: {
          hotelId_userId: {
            hotelId,
            userId: existingUser.id,
          },
        },
      });

      if (membership) {
        throw new ConflictException(
          'This user already has a membership. Manage that membership instead.',
        );
      }
    }

    // A newly issued invitation replaces outstanding older links.
    const previousInvitations = await tx.adminInvitation.findMany({
      where: {
        hotelId,
        email,
        acceptedAt: null,
        revokedAt: null,
      },
    });

    for (const previous of previousInvitations) {
      const reason = 'Replaced by a new invitation';

      await tx.adminInvitation.update({
        where: { id: previous.id },
        data: {
          revokedAt: new Date(),
          revokedBy: actor.id,
          revokeReason: reason,
        },
      });

      await tx.auditEvent.create({
        data: {
          hotelId,
          actorType: 'USER',
          actorId: actor.id,
          action: 'ADMIN_INVITATION_REVOKED',
          entityType: 'AdminInvitation',
          entityId: previous.id,
          reason,
        },
      });
    }

    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);

    const invitation = await tx.adminInvitation.create({
      data: {
        hotelId,
        email,
        tokenHash: hashToken(token),
        invitedBy: actor.id,
        targetUserId: existingUser?.id ?? null,
        expiresAt,
      },
    });

    await tx.auditEvent.create({
      data: {
        hotelId,
        actorType: 'USER',
        actorId: actor.id,
        action: 'ADMIN_INVITATION_CREATED',
        entityType: 'AdminInvitation',
        entityId: invitation.id,
        changes: {
          expiresAt: expiresAt.toISOString(),
          targetUserId: invitation.targetUserId,
        },
      },
    });

    const url = new URL('/join', this.config.getOrThrow<string>('WEB_ORIGIN'));

    url.hash = `token=${token}`;

    return {
      id: invitation.id,
      url: url.toString(),
      expiresAt,
    };
  }

  // Validate invitations and resolve the recipient -------------------------------------

  private async loadInvitation(tx: Prisma.TransactionClient, token: string) {
    const invitation = await tx.adminInvitation.findUnique({
      where: {
        tokenHash: hashToken(token),
      },
      include: {
        hotel: true,
        issuer: true,
      },
    });

    if (!invitation) {
      throw new GoneException('Invitation unavailable');
    }

    // Return a receipt for an already completed invitation.
    if (invitation.acceptedAt) {
      return invitation;
    }

    if (
      invitation.revokedAt ||
      invitation.expiresAt <= new Date() ||
      !invitation.hotel.isActive ||
      invitation.hotel.deletedAt ||
      !invitation.issuer.isActive ||
      invitation.issuer.deletedAt ||
      invitation.issuer.platformRole !== 'SUPER_ADMIN'
    ) {
      throw new GoneException('Invitation unavailable');
    }

    return invitation;
  }

  async resolveInvitation(token: string) {
    return this.transaction(async (tx) => {
      const invitation = await this.loadInvitation(tx, token);

      if (invitation.acceptedAt) {
        return { state: 'ACCEPTED' as const };
      }

      const user = await tx.user.findFirst({
        where: {
          email: {
            equals: invitation.email,
            mode: 'insensitive',
          },
        },
      });

      if (
        (user && (!user.isActive || user.deletedAt)) ||
        (invitation.targetUserId && invitation.targetUserId !== user?.id)
      ) {
        throw new GoneException('Invitation unavailable');
      }

      return {
        state: 'READY' as const,
        hotelName: invitation.hotel.name,
        email: invitation.email,
        existingAccount: Boolean(user),
        expiresAt: invitation.expiresAt,
      };
    });
  }

  async acceptNewAdministrator(input: AcceptNewAdministratorDto) {
    const preview = await this.resolveInvitation(input.token);

    if (preview.state === 'ACCEPTED') {
      return { accepted: true };
    }

    if (preview.existingAccount) {
      throw new ConflictException(
        'An account already exists. Sign in to accept this invitation.',
      );
    }

    if (input.password.length < 12 || input.password.length > 128) {
      throw new BadRequestException('Password must contain 12–128 characters');
    }

    // Hash outside the transaction to avoid holding it open
    // during expensive password hashing.
    const passwordHash = await hashPassword(input.password);

    return this.transaction(async (tx) => {
      const invitation = await this.loadInvitation(tx, input.token);

      if (invitation.acceptedAt) {
        return { accepted: true };
      }

      const existingUser = await tx.user.findFirst({
        where: {
          email: {
            equals: invitation.email,
            mode: 'insensitive',
          },
        },
      });

      if (existingUser || invitation.targetUserId) {
        throw new ConflictException(
          'An account already exists. Sign in to accept this invitation.',
        );
      }

      const user = await tx.user.create({
        data: {
          email: invitation.email,
          name: input.name,
          platformRole: 'USER',
          emailVerified: false,
        },
      });

      const account = await tx.account.create({
        data: {
          userId: user.id,
          accountId: user.id,
          providerId: 'credential',
          password: passwordHash,
        },
      });

      await tx.auditEvent.create({
        data: {
          hotelId: invitation.hotelId,
          actorType: 'SYSTEM',
          action: 'USER_CREATED',
          entityType: 'User',
          entityId: user.id,
          reason: 'Administrator invitation accepted',
          changes: {
            invitationId: invitation.id,
            credentialAccountId: account.id,
            platformRole: 'USER',
          },
        },
      });

      await this.grantMembership(tx, invitation, user.id);

      return { accepted: true };
    });
  }

  // Accept the invitation safely ---------------------------------------

  async acceptExistingAdministrator(token: string, actor: AuthenticatedUser) {
    return this.transaction(async (tx) => {
      const invitation = await this.loadInvitation(tx, token);

      if (invitation.acceptedAt) {
        if (invitation.acceptedBy !== actor.id) {
          throw new ForbiddenException('Invitation belongs to another account');
        }

        return { accepted: true };
      }

      const user = await tx.user.findFirst({
        where: {
          id: actor.id,
          isActive: true,
          deletedAt: null,
        },
      });

      if (
        !user ||
        user.email.toLowerCase() !== invitation.email ||
        (invitation.targetUserId && invitation.targetUserId !== user.id)
      ) {
        throw new ForbiddenException('Sign in using the invited email address');
      }

      await this.grantMembership(tx, invitation, user.id);

      return { accepted: true };
    });
  }

  private async grantMembership(
    tx: Prisma.TransactionClient,
    invitation: {
      id: string;
      hotelId: string;
      invitedBy: string;
    },
    userId: string,
  ) {
    const existing = await tx.hotelMembership.findUnique({
      where: {
        hotelId_userId: {
          hotelId: invitation.hotelId,
          userId,
        },
      },
    });

    if (existing && !existing.isActive) {
      throw new ForbiddenException(
        'This membership is disabled. Contact the platform administrator.',
      );
    }

    const claimed = await tx.adminInvitation.updateMany({
      where: {
        id: invitation.id,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
      data: {
        acceptedAt: new Date(),
        acceptedBy: userId,
      },
    });

    if (claimed.count !== 1) {
      throw new GoneException('Invitation unavailable');
    }

    if (!existing) {
      const membership = await tx.hotelMembership.create({
        data: {
          hotelId: invitation.hotelId,
          userId,
          role: 'ADMIN',
          isActive: true,
        },
      });

      await tx.auditEvent.create({
        data: {
          hotelId: invitation.hotelId,
          actorType: 'USER',
          actorId: userId,
          action: 'MEMBERSHIP_CREATED',
          entityType: 'HotelMembership',
          entityId: membership.id,
          changes: {
            invitationId: invitation.id,
            invitedBy: invitation.invitedBy,
            role: 'ADMIN',
          },
        },
      });
    }

    await tx.auditEvent.create({
      data: {
        hotelId: invitation.hotelId,
        actorType: 'USER',
        actorId: userId,
        action: 'ADMIN_INVITATION_ACCEPTED',
        entityType: 'AdminInvitation',
        entityId: invitation.id,
      },
    });
  }

  // Add invitation revocation ------------------------------------------

  async revokeInvitation(
    hotelId: string,
    invitationId: string,
    reason: string,
    actor: AuthenticatedUser,
  ) {
    return this.transaction(async (tx) => {
      await this.assertSuperAdmin(tx, actor);

      const invitation = await tx.adminInvitation.findFirst({
        where: {
          id: invitationId,
          hotelId,
        },
      });

      if (!invitation) {
        throw new NotFoundException('Invitation not found');
      }

      if (invitation.acceptedAt) {
        throw new ConflictException(
          'Invitation already accepted. Manage the membership instead.',
        );
      }

      if (invitation.revokedAt) {
        return { revoked: true };
      }

      await tx.adminInvitation.update({
        where: { id: invitation.id },
        data: {
          revokedAt: new Date(),
          revokedBy: actor.id,
          revokeReason: reason,
        },
      });

      await tx.auditEvent.create({
        data: {
          hotelId,
          actorType: 'USER',
          actorId: actor.id,
          action: 'ADMIN_INVITATION_REVOKED',
          entityType: 'AdminInvitation',
          entityId: invitation.id,
          reason,
        },
      });

      return { revoked: true };
    });
  }
}
