import { Inject, Injectable } from '@nestjs/common';
import type { ChangeStream, Collection, Db } from 'mongodb';
import { Collections, type PromotionDoc } from '../../../infra/database/collections';
import { MONGO_DB } from '../../../infra/database/mongo.constants';

@Injectable()
export class PromotionsRepository {
  private readonly collection: Collection<PromotionDoc>;

  constructor(@Inject(MONGO_DB) db: Db) {
    this.collection = db.collection<PromotionDoc>(Collections.promotions);
  }

  findActive(productId: number): Promise<PromotionDoc | null> {
    return this.collection.findOne({ _id: productId, endsAt: { $gt: new Date() } });
  }

  async upsert(productId: number, data: Omit<PromotionDoc, '_id'>): Promise<void> {
    await this.collection.updateOne({ _id: productId }, { $set: data }, { upsert: true });
  }

  async delete(productId: number): Promise<number> {
    return (await this.collection.deleteOne({ _id: productId })).deletedCount;
  }

  watch(): ChangeStream<PromotionDoc> {
    return this.collection.watch([{ $match: { operationType: { $in: ['insert', 'update', 'replace', 'delete'] } } }]);
  }
}
