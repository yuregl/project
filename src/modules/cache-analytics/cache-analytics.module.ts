import { Module } from '@nestjs/common';
import { CacheAnalyticsController } from './controllers/cache-analytics.controller';
import { RequestMetricsRepository } from './repositories/request-metrics.repository';
import { CacheAnalyticsService } from './services/cache-analytics.service';

@Module({
  controllers: [CacheAnalyticsController],
  providers: [CacheAnalyticsService, RequestMetricsRepository],
})
export class CacheAnalyticsModule {}
