import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { APIError } from 'better-auth/api';
import { prismaAdapter } from '@better-auth/prisma-adapter';
import { PrismaService } from '../../database/prisma.service.js';

@Injectable()
export class AuthService {
  readonly instance: ReturnType<typeof betterAuth>;

  constructor(prisma: PrismaService, config: ConfigService) {
    const secret = config.getOrThrow<string>('BETTER_AUTH_SECRET');

    if (secret.length < 32) {
      throw new Error('BETTER_AUTH_SECRET must be at least 32 characters');
    }

    this.instance = betterAuth<BetterAuthOptions>({
      secret,
      baseURL: config.getOrThrow<string>('BETTER_AUTH_URL'),
      basePath: '/api/auth',

      trustedOrigins: [config.getOrThrow<string>('WEB_ORIGIN')],

      database: prismaAdapter(prisma, {
        provider: 'postgresql',
      }),

      emailAndPassword: {
        enabled: true,
        disableSignUp: true,
        minPasswordLength: 12,
      },

      advanced: {
        database: {
          generateId: () => randomUUID(),
        },
        ipAddress: {
          ipAddressHeaders: ['x-auth-client-ip'],
        },
      },

      session: {
        expiresIn: 60 * 60 * 8,
        updateAge: 60 * 60,
        cookieCache: {
          enabled: false,
        },
      },

      rateLimit: {
        enabled: true,
        window: 60,
        max: 30,
      },

      databaseHooks: {
        session: {
          create: {
            before: async (session) => {
              const user = await prisma.user.findFirst({
                where: {
                  id: session.userId,
                  isActive: true,
                  deletedAt: null,
                },
                select: { id: true },
              });

              if (!user) {
                throw new APIError('FORBIDDEN', {
                  message: 'Account unavailable',
                });
              }

              return { data: session };
            },
          },
        },
      },
    });
  }
}
