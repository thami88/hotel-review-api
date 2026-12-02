import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';

import { AuditLogQueryDto } from './audit-log.dto.js';
import { projectAuditChanges } from './audit-log.projection.js';

const PAGE_SIZE = 20;

@Injectable()
export class AuditLogService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertHotelAccess(
    tx: Prisma.TransactionClient,
    userId: string,
    hotelId: string,
  ) {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: {
        platformRole: true,
        isActive: true,
        deletedAt: true,
      },
    });

    if (!user || !user.isActive || user.deletedAt !== null) {
      throw new ForbiddenException('Account access is unavailable.');
    }

    const isSuperAdmin = user.platformRole === 'SUPER_ADMIN';

    const hotel = await tx.hotel.findFirst({
      where: {
        id: hotelId,
        ...(isSuperAdmin
          ? {}
          : {
              isActive: true,
              deletedAt: null,
              memberships: {
                some: {
                  userId,
                  role: 'ADMIN' as const,
                  isActive: true,
                },
              },
            }),
      },
      select: { id: true },
    });

    if (!hotel) {
      throw new NotFoundException('Hotel not found or access unavailable.');
    }
  }

  async list(userId: string, hotelId: string, query: AuditLogQueryDto) {
    const from = query.from
      ? new Date(`${query.from}T00:00:00.000Z`)
      : undefined;

    const until = query.to ? new Date(`${query.to}T00:00:00.000Z`) : undefined;

    // An exclusive next-day boundary includes the entire selected end day.
    if (until) {
      until.setUTCDate(until.getUTCDate() + 1);
    }

    if (from && until && from >= until) {
      throw new BadRequestException(
        'The start date must not be after the end date.',
      );
    }

    return this.prisma.$transaction(
      async (tx) => {
        await this.assertHotelAccess(tx, userId, hotelId);

        const anchor = query.cursor
          ? await tx.auditEvent.findFirst({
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
          throw new BadRequestException('Invalid audit cursor.');
        }

        const where: Prisma.AuditEventWhereInput = {
          hotelId,
          ...(query.entityType ? { entityType: query.entityType } : {}),
          ...(query.actorType ? { actorType: query.actorType } : {}),
          createdAt: {
            ...(from ? { gte: from } : {}),
            ...(until ? { lt: until } : {}),
          },
          ...(anchor
            ? {
                OR: [
                  { createdAt: { lt: anchor.createdAt } },
                  {
                    createdAt: anchor.createdAt,
                    id: { lt: anchor.id },
                  },
                ],
              }
            : {}),
        };

        const rows = await tx.auditEvent.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: PAGE_SIZE + 1,
          select: {
            id: true,
            actorType: true,
            actorId: true,
            action: true,
            entityType: true,
            entityId: true,
            reason: true,
            changes: true,
            createdAt: true,
          },
        });

        const items = rows.slice(0, PAGE_SIZE);

        // Resolve names only for users referenced by this hotel's events.
        const actorIds = [
          ...new Set(
            items
              .filter(
                (event) => event.actorType === 'USER' && event.actorId !== null,
              )
              .map((event) => event.actorId!),
          ),
        ];

        const actors = actorIds.length
          ? await tx.user.findMany({
              where: { id: { in: actorIds } },
              select: {
                id: true,
                name: true,
              },
            })
          : [];

        const names = new Map(actors.map((actor) => [actor.id, actor.name]));

        return {
          items: items.map((event) => ({
            ...event,
            actorName:
              event.actorType === 'USER' && event.actorId
                ? (names.get(event.actorId) ?? null)
                : null,
            changes: projectAuditChanges(event.entityType, event.changes),
          })),
          nextCursor:
            rows.length > PAGE_SIZE ? items[items.length - 1]!.id : null,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );
  }
}
