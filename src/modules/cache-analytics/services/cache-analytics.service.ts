import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { CacheService } from '../../../infra/redis/cache.service';
import { REDIS_CLIENT, type RedisClient } from '../../../infra/redis/redis.constants';
import { RequestMetricsRepository, type TimeUnit } from '../repositories/request-metrics.repository';

function parseInfo(info: string, wanted: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of info.split('\r\n')) {
    const [k, v] = line.split(':');
    if (k && v !== undefined && wanted.includes(k)) out[k] = v;
  }
  return out;
}

@Injectable()
export class CacheAnalyticsService {
  constructor(
    private readonly metrics: RequestMetricsRepository,
    private readonly cache: CacheService,
    @Inject(REDIS_CLIENT) private readonly redis: RedisClient,
  ) {}

  async byRoute(minutes: number) {
    const routes = await this.metrics.byRoute(new Date(Date.now() - minutes * 60_000));
    return routes.map((r) => {
      const by = r.byCacheStatus as { cacheStatus: string; p50: number }[];
      const hit = by.find((b) => b.cacheStatus === 'HIT')?.p50;
      const direct = by.find((b) => b.cacheStatus === 'BYPASS')?.p50 ?? by.find((b) => b.cacheStatus === 'DISABLED')?.p50 ?? by.find((b) => b.cacheStatus === 'MISS')?.p50;
      return { ...r, speedupP50: hit && direct ? Math.round((direct / hit) * 10) / 10 : null };
    });
  }

  timeline(minutes: number, unit: TimeUnit) {
    return this.metrics.timeline(new Date(Date.now() - minutes * 60_000), unit);
  }

  async redisStats() {
    if (!this.redis.isReady) return { available: false };
    const [counters, stats, memory, keyCount] = await Promise.all([
      this.redis.hGetAll(this.cache.keys.stats),
      this.redis.info('stats'),
      this.redis.info('memory'),
      this.redis.dbSize(),
    ]);
    return {
      available: true,
      bffCounters: counters,
      keyCount,
      server: {
        ...parseInfo(stats, ['keyspace_hits', 'keyspace_misses', 'evicted_keys', 'expired_keys', 'total_commands_processed']),
        ...parseInfo(memory, ['used_memory_human', 'maxmemory_human', 'maxmemory_policy']),
      },
    };
  }

  async invalidate(pattern?: string) {
    const p = pattern ?? `${this.cache.keys.prefix}:*`;
    if (!p.startsWith('bff:')) throw new BadRequestException('o padrão deve começar com bff:');
    return { pattern: p, removed: await this.cache.invalidatePattern(p) };
  }
}
