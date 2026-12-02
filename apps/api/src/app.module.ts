import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { DatabaseModule } from './database/database.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { HotelsModule } from './modules/hotels/hotels.module.js';
import { ReviewCollectionModule } from './modules/review-collection/review-collection.module.js';
import { ReviewsModule } from './modules/reviews/reviews.module.js';
import { ThrottlerModule } from '@nestjs/throttler';
import { PublicApiModule } from './modules/public-api/public-api.module.js';
import { OnboardingModule } from './modules/onboarding/onboarding.module.js';
import { AccessManagementModule } from './modules/access-management/access-management.module.js';
import { AuditLogModule } from './modules/audit-log/audit-log.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 60,
      },
    ]),
    DatabaseModule,
    AuthModule,
    HotelsModule,
    ReviewCollectionModule,
    ReviewsModule,
    PublicApiModule,
    OnboardingModule,
    AccessManagementModule,
    AuditLogModule
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
