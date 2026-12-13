import { Injectable } from '@nestjs/common';
import type { Document } from 'mongodb';
import { CacheService } from '../../../infra/redis/cache.service';
import type { SalesQueryDto } from '../dto/sales-query.dto';
import {
  monthlyRevenuePipeline,
  overviewPipeline,
  topCustomersByStatePipeline,
  topProductsPipeline,
  type DateRange,
} from '../repositories/sales.pipelines';
import { SalesRepository } from '../repositories/sales.repository';

@Injectable()
export class SalesService {
  constructor(
    private readonly cache: CacheService,
    private readonly repository: SalesRepository,
  ) {}

  async overview(q: SalesQueryDto) {
    const result = await this.run('overview', q, overviewPipeline(this.range(q)));
    return Array.isArray(result) ? (result[0] ?? {}) : result;
  }

  topProducts(q: SalesQueryDto) {
    return this.run('top-products', q, topProductsPipeline(this.range(q), q.limit ?? 10));
  }

  monthly(q: SalesQueryDto) {
    return this.run('monthly', q, monthlyRevenuePipeline(this.range(q)));
  }

  topCustomersByState(q: SalesQueryDto) {
    return this.run('top-customers-by-state', q, topCustomersByStatePipeline(this.range(q), Math.min(q.limit ?? 3, 10)));
  }

  private range(q: SalesQueryDto): DateRange {
    const to = q.to ? new Date(`${q.to.slice(0, 10)}T00:00:00Z`) : new Date();
    const from = q.from ? new Date(`${q.from.slice(0, 10)}T00:00:00Z`) : new Date(to.getTime() - 365 * 86_400_000);
    return { from, to };
  }

  private run(name: string, q: SalesQueryDto, pipeline: Document[]): Promise<Document[] | Document> {
    if (q.explain) return this.repository.explain(pipeline);
    const { from, to } = this.range(q);
    const key = this.cache.keys.analytics(name, {
      from: from.toISOString().slice(0, 10),
      to: to.toISOString().slice(0, 13),
      limit: q.limit ?? 0,
    });
    return this.cache.getOrSet('analytics', key, () => this.repository.aggregate(pipeline));
  }
}
