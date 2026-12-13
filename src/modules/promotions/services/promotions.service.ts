import { Injectable } from '@nestjs/common';
import { CacheService } from '../../../infra/redis/cache.service';
import type { UpsertPromotionDto } from '../dto/upsert-promotion.dto';
import type { Promotion } from '../promotions.types';
import { PromotionsRepository } from '../repositories/promotions.repository';

@Injectable()
export class PromotionsService {
  constructor(
    private readonly cache: CacheService,
    private readonly repository: PromotionsRepository,
  ) {}

  getActive(productId: number): Promise<Promotion | null> {
    return this.cache.getOrSet('promotion', this.cache.keys.promotion(productId), async () => {
      const doc = await this.repository.findActive(productId);
      return doc ? { discountPercent: doc.discountPercent, label: doc.label, endsAt: doc.endsAt.toISOString() } : null;
    });
  }

  async upsert(productId: number, dto: UpsertPromotionDto) {
    const now = new Date();
    const data = {
      discountPercent: dto.discountPercent,
      label: dto.label ?? `-${dto.discountPercent}%`,
      endsAt: new Date(now.getTime() + (dto.durationMinutes ?? 60) * 60_000),
      updatedAt: now,
    };
    await this.repository.upsert(productId, data);
    return { productId, ...data };
  }

  async remove(productId: number) {
    return { deleted: await this.repository.delete(productId) };
  }
}
