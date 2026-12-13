import { Inject, Injectable } from '@nestjs/common';
import type { ChangeStream, Collection, Db } from 'mongodb';
import { Collections, type CacheFlagDoc } from '../../../infra/database/collections';
import { MONGO_DB } from '../../../infra/database/mongo.constants';

@Injectable()
export class FeatureFlagsRepository {
  private readonly collection: Collection<CacheFlagDoc>;

  constructor(@Inject(MONGO_DB) db: Db) {
    this.collection = db.collection<CacheFlagDoc>(Collections.featureFlags);
  }

  async ensureCacheFlag(defaults: Omit<CacheFlagDoc, '_id' | 'updatedAt'>): Promise<CacheFlagDoc> {
    const doc = await this.collection.findOneAndUpdate(
      { _id: 'cache' },
      { $setOnInsert: { ...defaults, updatedAt: new Date() } },
      { upsert: true, returnDocument: 'after' },
    );
    return doc!;
  }

  async updateCacheFlag(set: Record<string, unknown>, unset: Record<string, ''> = {}): Promise<CacheFlagDoc> {
    const update: Record<string, unknown> = { $set: { ...set, updatedAt: new Date() } };
    if (Object.keys(unset).length > 0) update.$unset = unset;
    const doc = await this.collection.findOneAndUpdate({ _id: 'cache' }, update, { returnDocument: 'after' });
    return doc!;
  }

  watchCacheFlag(): ChangeStream<CacheFlagDoc> {
    return this.collection.watch([{ $match: { 'documentKey._id': 'cache' } }], { fullDocument: 'updateLookup' });
  }
}
