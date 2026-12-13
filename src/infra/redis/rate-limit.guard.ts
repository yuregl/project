import { HttpException, HttpStatus, Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { Request, Response } from 'express';
import { appConfig } from '../config/app.config';
import { REDIS_CLIENT, type RedisClient } from './redis.constants';

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: RedisClient,
    @Inject(appConfig.KEY) private readonly config: ConfigType<typeof appConfig>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();
    const limit = this.config.rateLimitPerMinute;
    if (!req.originalUrl.startsWith('/api/') || limit <= 0 || !this.redis.isReady) return true;

    const windowSeconds = 60;
    const nowSeconds = Math.floor(Date.now() / 1000);
    const window = Math.floor(nowSeconds / windowSeconds);
    const resetSeconds = (window + 1) * windowSeconds - nowSeconds;
    const key = `bff:ratelimit:${req.ip}:${window}`;

    let count: number;
    try {
      [count] = (await this.redis.multi().incr(key).expire(key, windowSeconds).exec()) as unknown as [number, number];
    } catch {
      return true;
    }

    res.setHeader('x-ratelimit-limit', limit);
    res.setHeader('x-ratelimit-remaining', Math.max(0, limit - count));
    if (count > limit) {
      res.setHeader('retry-after', resetSeconds);
      throw new HttpException({ error: 'rate_limited', retryAfterSeconds: resetSeconds }, HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}
