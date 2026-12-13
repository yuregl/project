import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { UpstreamExceptionFilter } from './infra/http/upstream-exception.filter';
import { InfraModule } from './infra/infra.module';
import { RateLimitGuard } from './infra/redis/rate-limit.guard';
import { HealthModule } from './modules/health/health.module';

@Module({
  imports: [
    InfraModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useExisting: RateLimitGuard },
    { provide: APP_FILTER, useClass: UpstreamExceptionFilter },
  ],
})
export class AppModule {}
