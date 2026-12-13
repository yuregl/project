import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import type { Db } from 'mongodb';
import { Collections, type RequestMetricDoc } from '../database/collections';
import { MONGO_DB } from '../database/mongo.constants';

@Injectable()
export class MetricsRecorderService implements OnApplicationShutdown {
  private readonly logger = new Logger(MetricsRecorderService.name);
  private buffer: RequestMetricDoc[] = [];
  private readonly timer = setInterval(() => void this.flush(), 1000).unref();

  constructor(@Inject(MONGO_DB) private readonly db: Db) {}

  push(doc: RequestMetricDoc): void {
    this.buffer.push(doc);
    if (this.buffer.length >= 200) void this.flush();
  }

  async flush(): Promise<void> {
    if (this.buffer.length === 0) return;
    const batch = this.buffer;
    this.buffer = [];
    try {
      await this.db.collection<RequestMetricDoc>(Collections.requestMetrics).insertMany(batch, { ordered: false });
    } catch (err) {
      this.logger.warn(`falha ao gravar ${batch.length} métricas: ${(err as Error).message}`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.flush();
  }
}
