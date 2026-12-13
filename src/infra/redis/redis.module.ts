import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { setTimeout as sleep } from 'node:timers/promises';
import { appConfig } from '../config/app.config';
import { CacheService } from './cache.service';
import { RateLimitGuard } from './rate-limit.guard';
import { buildRedisClient, REDIS_CLIENT, type RedisClient } from './redis.constants';

const logger = new Logger('Redis');

@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [appConfig.KEY],
      useFactory: async (config: ConfigType<typeof appConfig>): Promise<RedisClient> => {
        const client = buildRedisClient(config.redisUrl);
        client.on('error', (err: Error) => logger.error(err.message));

        const connecting = client.connect().then(() => undefined);
        connecting.catch(() => {});
        await Promise.race([connecting, sleep(2000)]);
        if (!client.isReady) logger.warn('Redis indisponível: BFF subiu em modo degradado (sem cache)');
        return client;
      },
    },
    CacheService,
    RateLimitGuard,
  ],
  exports: [REDIS_CLIENT, CacheService, RateLimitGuard],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: RedisClient) {}

  async onApplicationShutdown(): Promise<void> {
    if (this.redis.isOpen) await this.redis.close();
  }
}
