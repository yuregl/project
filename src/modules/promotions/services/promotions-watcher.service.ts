import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import type { ChangeStream } from 'mongodb';
import type { PromotionDoc } from '../../../infra/database/collections';
import { CacheService } from '../../../infra/redis/cache.service';
import { PromotionsRepository } from '../repositories/promotions.repository';

@Injectable()
export class PromotionsWatcherService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PromotionsWatcherService.name);
  private stream?: ChangeStream<PromotionDoc>;

  constructor(
    private readonly repository: PromotionsRepository,
    private readonly cache: CacheService,
  ) {}

  onApplicationBootstrap(): void {
    this.stream = this.repository.watch();
    this.stream.on('change', (change) => {
      if (!('documentKey' in change)) return;
      const productId = change.documentKey._id as number;
      this.cache
        .invalidate(this.cache.keys.promotion(productId))
        .then(() => this.logger.log(`promoção ${productId} (${change.operationType}) -> cache invalidado`))
        .catch((err: Error) => this.logger.warn(`falha ao invalidar promoção ${productId}: ${err.message}`));
    });
    this.stream.on('error', (err) => this.logger.error(`change stream falhou: ${err.message}`));
  }

  async onModuleDestroy(): Promise<void> {
    await this.stream?.close();
  }
}
