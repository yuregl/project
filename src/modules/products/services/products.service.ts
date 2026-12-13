import { Injectable } from '@nestjs/common';
import { CacheService } from '../../../infra/redis/cache.service';
import { PromotionsService } from '../../promotions/services/promotions.service';
import type { Promotion } from '../../promotions/promotions.types';
import type { Product, ProductSummary } from '../products.types';
import { CatalogRepository } from '../repositories/catalog.repository';

export interface ProductPage {
  product: Product;
  related: ProductSummary[];
  promotion: Promotion | null;
  finalPrice: number;
  degraded: string[];
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly cache: CacheService,
    private readonly catalog: CatalogRepository,
    private readonly promotions: PromotionsService,
  ) {}

  async getPage(id: number): Promise<ProductPage> {
    const product = await this.cache.getOrSet('product', this.cache.keys.product(id), () =>
      this.catalog.findById(id),
    );

    const [related, promotion] = await Promise.allSettled([
      this.cache.getOrSet('productsByCategory', this.cache.keys.productsByCategory(product.category, 6), () =>
        this.catalog.findByCategory(product.category, 6),
      ),
      this.promotions.getActive(id),
    ]);

    const degraded: string[] = [];
    if (related.status === 'rejected') degraded.push('related');
    if (promotion.status === 'rejected') degraded.push('promotion');

    const promo = promotion.status === 'fulfilled' ? promotion.value : null;
    return {
      product,
      related: related.status === 'fulfilled' ? related.value.filter((p) => p.id !== id) : [],
      promotion: promo,
      finalPrice: promo ? Math.round(product.price * (100 - promo.discountPercent)) / 100 : product.price,
      degraded,
    };
  }
}
