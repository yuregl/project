import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { appConfig } from '../../../infra/config/app.config';
import { HttpClientService } from '../../../infra/http/http-client.service';
import type { Product, ProductSummary } from '../products.types';

type RawProduct = Omit<Product, 'reviews'> & { reviews: (Product['reviews'][number] & { reviewerEmail?: string })[] };

@Injectable()
export class CatalogRepository {
  constructor(
    private readonly http: HttpClientService,
    @Inject(appConfig.KEY) private readonly config: ConfigType<typeof appConfig>,
  ) {}

  async findById(id: number): Promise<Product> {
    const p = await this.http.getJson<RawProduct>('catalog', `${this.config.upstream.catalog}/products/${id}`);
    return { ...p, reviews: p.reviews.map(({ reviewerEmail: _omit, ...r }) => r) };
  }

  async findByCategory(slug: string, limit: number): Promise<ProductSummary[]> {
    const qs = new URLSearchParams({ limit: String(limit), select: 'title,price,rating,thumbnail' });
    const data = await this.http.getJson<{ products: ProductSummary[] }>(
      'catalog',
      `${this.config.upstream.catalog}/products/category/${encodeURIComponent(slug)}?${qs}`,
    );
    return data.products;
  }
}
