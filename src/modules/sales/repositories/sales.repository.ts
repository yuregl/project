import { Inject, Injectable } from '@nestjs/common';
import type { Collection, Db, Document } from 'mongodb';
import { Collections, type OrderDoc } from '../../../infra/database/collections';
import { MONGO_DB } from '../../../infra/database/mongo.constants';

@Injectable()
export class SalesRepository {
  private readonly orders: Collection<OrderDoc>;

  constructor(@Inject(MONGO_DB) db: Db) {
    this.orders = db.collection<OrderDoc>(Collections.orders);
  }

  aggregate<T extends Document>(pipeline: Document[]): Promise<T[]> {
    return this.orders.aggregate<T>(pipeline, { allowDiskUse: true }).toArray();
  }

  explain(pipeline: Document[]): Promise<Document> {
    return this.orders.aggregate(pipeline).explain('executionStats');
  }
}
