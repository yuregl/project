import { Controller, DefaultValuePipe, Delete, Get, ParseEnumPipe, ParseIntPipe, Query } from '@nestjs/common';
import type { TimeUnit } from '../repositories/request-metrics.repository';
import { CacheAnalyticsService } from '../services/cache-analytics.service';

enum Unit {
  second = 'second',
  minute = 'minute',
  hour = 'hour',
}

@Controller()
export class CacheAnalyticsController {
  constructor(private readonly analytics: CacheAnalyticsService) {}

  @Get('analytics/cache')
  byRoute(@Query('minutes', new DefaultValuePipe(60), ParseIntPipe) minutes: number) {
    return this.analytics.byRoute(minutes);
  }

  @Get('analytics/cache/timeline')
  timeline(
    @Query('minutes', new DefaultValuePipe(30), ParseIntPipe) minutes: number,
    @Query('unit', new DefaultValuePipe(Unit.minute), new ParseEnumPipe(Unit)) unit: TimeUnit,
  ) {
    return this.analytics.timeline(minutes, unit);
  }

  @Get('analytics/cache/redis')
  redis() {
    return this.analytics.redisStats();
  }

  @Delete('admin/cache')
  invalidate(@Query('pattern') pattern?: string) {
    return this.analytics.invalidate(pattern);
  }
}
