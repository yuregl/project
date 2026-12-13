import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { setTimeout as sleep } from 'node:timers/promises';
import { appConfig } from '../config/app.config';
import { currentContext, requestContext, type CacheStatus } from '../context/request-context';
import { buildCacheKeys, type CacheKeys } from './cache-keys';
import { CACHE_POLICY, type CachePolicy, type CachePolicyResolver, type CacheResource } from './cache-policy';
import { REDIS_CLIENT, type RedisClient } from './redis.constants';

interface Envelope<T> {
  v: T;
  freshUntil: number;
}

@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);
  private readonly inFlight = new Map<string, Promise<unknown>>();
  readonly keys: CacheKeys;

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: RedisClient,
    @Inject(appConfig.KEY) private readonly config: ConfigType<typeof appConfig>,
    @Optional() @Inject(CACHE_POLICY) private readonly policies?: CachePolicyResolver,
  ) {
    this.keys = buildCacheKeys(config.cacheVersion);
  }

  get isAvailable(): boolean {
    return this.redis.isReady;
  }

  policyFor(resource: CacheResource): CachePolicy {
    return (
      this.policies?.resolve(resource) ?? {
        enabled: true,
        ttlSeconds: this.config.cacheDefaultTtlSeconds,
        staleSeconds: this.config.cacheDefaultStaleSeconds,
      }
    );
  }

  async getOrSet<T>(resource: CacheResource, key: string, loader: () => Promise<T>): Promise<T> {
    if (currentContext()?.bypassCache) {
      this.record(key, 'BYPASS');
      return loader();
    }

    const policy = this.policyFor(resource);
    if (!policy.enabled) {
      this.record(key, 'DISABLED');
      return loader();
    }

    if (!this.redis.isReady) {
      this.record(key, 'ERROR');
      return this.singleFlight(key, loader);
    }

    let envelope: Envelope<T> | null;
    try {
      envelope = await this.readEnvelope<T>(key);
    } catch {
      this.record(key, 'ERROR');
      return this.singleFlight(key, loader);
    }

    if (envelope) {
      if (Date.now() < envelope.freshUntil) {
        this.record(key, 'HIT');
        return envelope.v;
      }
      this.record(key, 'STALE');
      this.revalidateInBackground(key, policy, loader);
      return envelope.v;
    }

    this.record(key, 'MISS');
    return this.singleFlight(key, () => this.loadWithLock(key, policy, loader));
  }

  async invalidate(key: string): Promise<void> {
    if (this.redis.isReady) await this.redis.unlink(key);
  }

  async invalidatePattern(pattern: string): Promise<number> {
    let removed = 0;
    for await (const batch of this.redis.scanIterator({ MATCH: pattern, COUNT: 200 })) {
      if (batch.length > 0) removed += await this.redis.unlink(batch);
    }
    return removed;
  }

  private singleFlight<T>(key: string, fn: () => Promise<T>): Promise<T> {
    if (!this.config.stampedeProtection) return fn();
    const pending = this.inFlight.get(key);
    if (pending) return pending as Promise<T>;
    const promise = fn().finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, promise);
    return promise;
  }

  private record(key: string, status: CacheStatus): void {
    currentContext()?.cacheEvents.push({ key, status });
    if (this.redis.isReady) this.redis.hIncrBy(this.keys.stats, status, 1).catch(() => {});
  }

  private async readEnvelope<T>(key: string): Promise<Envelope<T> | null> {
    const raw = await this.redis.get(key);
    return raw ? (JSON.parse(raw) as Envelope<T>) : null;
  }

  private async loadAndStore<T>(key: string, policy: CachePolicy, loader: () => Promise<T>): Promise<T> {
    const value = await loader();
    const envelope: Envelope<T> = { v: value, freshUntil: Date.now() + policy.ttlSeconds * 1000 };
    await this.redis
      .set(key, JSON.stringify(envelope), { expiration: { type: 'EX', value: policy.ttlSeconds + policy.staleSeconds } })
      .catch(() => {});
    return value;
  }

  private async loadWithLock<T>(key: string, policy: CachePolicy, loader: () => Promise<T>): Promise<T> {
    if (!this.config.stampedeProtection) return this.loadAndStore(key, policy, loader);

    const lockKey = this.keys.lock(key);
    const acquired = await this.redis
      .set(lockKey, String(process.pid), { condition: 'NX', expiration: { type: 'PX', value: 5000 } })
      .catch(() => null);

    if (acquired === 'OK') {
      try {
        return await this.loadAndStore(key, policy, loader);
      } finally {
        await this.redis.del(lockKey).catch(() => {});
      }
    }

    for (let attempt = 0; attempt < 20; attempt++) {
      await sleep(50);
      const envelope = await this.readEnvelope<T>(key).catch(() => null);
      if (envelope) return envelope.v;
    }
    return this.loadAndStore(key, policy, loader);
  }

  private revalidateInBackground<T>(key: string, policy: CachePolicy, loader: () => Promise<T>): void {
    requestContext.exit(() => {
      this.singleFlight(key, () => this.loadWithLock(key, policy, loader)).catch((err: Error) =>
        this.logger.warn(`falha ao revalidar ${key}: ${err.message}`),
      );
    });
  }
}
