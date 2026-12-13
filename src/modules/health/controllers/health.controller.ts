import { Controller, Get, Inject } from '@nestjs/common';
import type { Db } from 'mongodb';
import { MONGO_DB } from '../../../infra/database/mongo.constants';
import { REDIS_CLIENT, type RedisClient } from '../../../infra/redis/redis.constants';

@Controller('health')
export class HealthController {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: RedisClient,
    @Inject(MONGO_DB) private readonly db: Db,
  ) {}

  @Get()
  async check() {
    const [redis, mongo] = await Promise.all([
      this.redis.isReady ? this.redis.ping().then(() => true, () => false) : false,
      this.db.command({ ping: 1 }).then(() => true, () => false),
    ]);
    return { status: mongo ? (redis ? 'ok' : 'degraded') : 'down', redis, mongo };
  }
}
