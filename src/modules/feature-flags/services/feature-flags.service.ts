import { BadRequestException, Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import type { ChangeStream } from 'mongodb';
import { appConfig } from '../../../infra/config/app.config';
import type { CacheFlagDoc } from '../../../infra/database/collections';
import {
  CACHE_RESOURCES,
  type CachePolicy,
  type CachePolicyResolver,
  type CacheResource,
} from '../../../infra/redis/cache-policy';
import { CacheResourceOverrideDto, type UpdateCacheFlagDto } from '../dto/update-cache-flag.dto';
import { FeatureFlagsRepository } from '../repositories/feature-flags.repository';

@Injectable()
export class FeatureFlagsService implements CachePolicyResolver, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FeatureFlagsService.name);
  private flag: CacheFlagDoc;
  private stream?: ChangeStream<CacheFlagDoc>;

  constructor(
    private readonly repository: FeatureFlagsRepository,
    @Inject(appConfig.KEY) private readonly config: ConfigType<typeof appConfig>,
  ) {
    this.flag = { _id: 'cache', ...this.defaults(), updatedAt: new Date() };
  }

  async onModuleInit(): Promise<void> {
    this.flag = await this.repository.ensureCacheFlag(this.defaults());
    this.logger.log(`flag cache: enabled=${this.flag.enabled} ttl=${this.flag.ttlSeconds}s stale=${this.flag.staleSeconds}s`);

    this.stream = this.repository.watchCacheFlag();
    this.stream.on('change', (change) => {
      if (change.operationType === 'delete') {
        this.flag = { _id: 'cache', ...this.defaults(), updatedAt: new Date() };
      } else if ('fullDocument' in change && change.fullDocument) {
        this.flag = change.fullDocument;
      }
      this.logger.log(`flag cache alterada (${change.operationType}): enabled=${this.flag.enabled} ttl=${this.flag.ttlSeconds}s`);
    });
    this.stream.on('error', (err) => this.logger.error(`change stream de feature flags falhou: ${err.message}`));
  }

  async onModuleDestroy(): Promise<void> {
    await this.stream?.close();
  }

  resolve(resource: CacheResource): CachePolicy {
    const override = this.flag.resources?.[resource] ?? {};
    return {
      enabled: this.flag.enabled && (override.enabled ?? true),
      ttlSeconds: override.ttlSeconds ?? this.flag.ttlSeconds,
      staleSeconds: override.staleSeconds ?? this.flag.staleSeconds,
    };
  }

  getCacheFlag() {
    const { _id, ...flag } = this.flag;
    return {
      ...flag,
      effective: Object.fromEntries(CACHE_RESOURCES.map((r) => [r, this.resolve(r)])),
    };
  }

  async updateCacheFlag(dto: UpdateCacheFlagDto) {
    const set: Record<string, unknown> = {};
    if (dto.enabled !== undefined) set.enabled = dto.enabled;
    if (dto.ttlSeconds !== undefined) set.ttlSeconds = dto.ttlSeconds;
    if (dto.staleSeconds !== undefined) set.staleSeconds = dto.staleSeconds;

    for (const [resource, raw] of Object.entries(dto.resources ?? {})) {
      if (!(CACHE_RESOURCES as readonly string[]).includes(resource)) {
        throw new BadRequestException(`recurso "${resource}" inválido. Use: ${CACHE_RESOURCES.join(', ')}`);
      }
      const override = plainToInstance(CacheResourceOverrideDto, raw);
      const errors = validateSync(override, { whitelist: true, forbidNonWhitelisted: true });
      if (errors.length > 0) {
        throw new BadRequestException(errors.flatMap((e) => Object.values(e.constraints ?? {})).map((m) => `${resource}.${m}`));
      }
      for (const field of ['enabled', 'ttlSeconds', 'staleSeconds'] as const) {
        if (override[field] !== undefined) set[`resources.${resource}.${field}`] = override[field];
      }
    }

    this.flag = await this.repository.updateCacheFlag(set);
    return this.getCacheFlag();
  }

  async resetResource(resource: string) {
    if (!(CACHE_RESOURCES as readonly string[]).includes(resource)) {
      throw new BadRequestException(`recurso "${resource}" inválido. Use: ${CACHE_RESOURCES.join(', ')}`);
    }
    this.flag = await this.repository.updateCacheFlag({}, { [`resources.${resource}`]: '' });
    return this.getCacheFlag();
  }

  private defaults(): Omit<CacheFlagDoc, '_id' | 'updatedAt'> {
    return {
      enabled: true,
      ttlSeconds: this.config.cacheDefaultTtlSeconds,
      staleSeconds: this.config.cacheDefaultStaleSeconds,
      resources: {},
    };
  }
}
