import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { UpstreamExceptionFilter } from './infra/http/upstream-exception.filter';
import { InfraModule } from './infra/infra.module';
import { RateLimitGuard } from './infra/redis/rate-limit.guard';
import { CacheAnalyticsModule } from './modules/cache-analytics/cache-analytics.module';
import { CitiesModule } from './modules/cities/cities.module';
import { FeatureFlagsModule } from './modules/feature-flags/feature-flags.module';
import { HealthModule } from './modules/health/health.module';
import { PokemonModule } from './modules/pokemon/pokemon.module';
import { ProductsModule } from './modules/products/products.module';
import { PromotionsModule } from './modules/promotions/promotions.module';
import { SalesModule } from './modules/sales/sales.module';

@Module({
  imports: [
    InfraModule,
    FeatureFlagsModule,
    HealthModule,
    CitiesModule,
    ProductsModule,
    PromotionsModule,
    PokemonModule,
    SalesModule,
    CacheAnalyticsModule,
  ],
  providers: [
    { provide: APP_GUARD, useExisting: RateLimitGuard },
    { provide: APP_FILTER, useClass: UpstreamExceptionFilter },
  ],
})
export class AppModule {}
