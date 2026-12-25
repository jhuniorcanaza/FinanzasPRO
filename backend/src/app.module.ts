import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { UserReadCacheInterceptor } from './common/cache/user-cache.interceptor';
import { RealIpThrottlerGuard } from './common/guards/real-ip-throttler.guard';
import { PrismaModule } from './prisma/prisma.module';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { AccountsModule } from './modules/accounts/accounts.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { TransactionsModule } from './modules/transactions/transactions.module';
import { ResaleModule } from './modules/resale/resale.module';
import { GoalsModule } from './modules/goals/goals.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { AdminModule } from './modules/admin/admin.module';
import { RemindersModule } from './modules/reminders/reminders.module';
import { DebtsModule } from './modules/debts/debts.module';
import { AiModule } from './modules/ai/ai.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ThrottlerModule.forRoot([
      {
        name: 'short',
        ttl: 1_000,
        limit: 25,
      },
      {
        name: 'default',
        ttl: 60_000,
        limit: 150,
      },
    ]),
    PrismaModule,
    HealthModule,
    AuthModule,
    AccountsModule,
    CategoriesModule,
    TransactionsModule,
    ResaleModule,
    GoalsModule,
    DashboardModule,
    AdminModule,
    RemindersModule,
    DebtsModule,
    AiModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: RealIpThrottlerGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: UserReadCacheInterceptor,
    },
  ],
})
export class AppModule {}
