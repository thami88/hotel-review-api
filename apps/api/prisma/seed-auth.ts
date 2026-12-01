import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { hashPassword } from 'better-auth/crypto';

import { PrismaClient } from '../src/generated/prisma/client.js';

const databaseUrl = process.env.DATABASE_URL;
const password = process.env.DEV_SEED_PASSWORD;

if (
  process.env.NODE_ENV === 'production' ||
  !databaseUrl ||
  !['localhost', '127.0.0.1'].includes(new URL(databaseUrl).hostname)
) {
  throw new Error('This seed is for a local development database only');
}

if (!password || password.length < 12 || password.length > 128) {
  throw new Error('Set DEV_SEED_PASSWORD to 12–128 characters');
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: databaseUrl,
  }),
});

try {
  const passwordHash = await hashPassword(password);

  await prisma.$transaction(async (tx) => {
    const existing = await tx.user.count({
      where: {
        email: {
          in: [
            'super@example.test',
            'hotel-a@example.test',
            'hotel-b@example.test',
          ],
        },
      },
    });

    if (existing > 0) {
      throw new Error(
        'Demo accounts already exist; this seed will not overwrite them',
      );
    }

    const hotelA = await tx.hotel.create({
      data: { name: 'Hotel A', slug: 'demo-hotel-a' },
    });

    const hotelB = await tx.hotel.create({
      data: { name: 'Hotel B', slug: 'demo-hotel-b' },
    });

    for (const hotel of [hotelA, hotelB]) {
      await tx.auditEvent.create({
        data: {
          hotelId: hotel.id,
          actorType: 'SYSTEM',
          action: 'HOTEL_CREATED',
          entityType: 'Hotel',
          entityId: hotel.id,
          reason: 'Local development seed',
        },
      });
    }

    const accounts = [
      {
        email: 'super@example.test',
        name: 'Super Admin',
        platformRole: 'SUPER_ADMIN' as const,
        hotelId: null,
      },
      {
        email: 'hotel-a@example.test',
        name: 'Hotel A Admin',
        platformRole: 'USER' as const,
        hotelId: hotelA.id,
      },
      {
        email: 'hotel-b@example.test',
        name: 'Hotel B Admin',
        platformRole: 'USER' as const,
        hotelId: hotelB.id,
      },
    ];

    for (const account of accounts) {
      const user = await tx.user.create({
        data: {
          email: account.email,
          name: account.name,
          platformRole: account.platformRole,
        },
      });

      await tx.account.create({
        data: {
          userId: user.id,
          accountId: user.id,
          providerId: 'credential',
          password: passwordHash,
        },
      });

      await tx.auditEvent.create({
        data: {
          actorType: 'SYSTEM',
          action: 'USER_CREATED',
          entityType: 'User',
          entityId: user.id,
          changes: {
            platformRole: account.platformRole,
          },
          reason: 'Local development seed',
        },
      });

      if (account.hotelId) {
        const membership = await tx.hotelMembership.create({
          data: {
            hotelId: account.hotelId,
            userId: user.id,
            role: 'ADMIN',
          },
        });

        await tx.auditEvent.create({
          data: {
            hotelId: account.hotelId,
            actorType: 'SYSTEM',
            action: 'MEMBERSHIP_CREATED',
            entityType: 'HotelMembership',
            entityId: membership.id,
            changes: {
              userId: user.id,
              role: 'ADMIN',
            },
            reason: 'Local development seed',
          },
        });
      }
    }

    console.log('Hotel A ID:', hotelA.id);
    console.log('Hotel B ID:', hotelB.id);
  });
} finally {
  await prisma.$disconnect();
}
