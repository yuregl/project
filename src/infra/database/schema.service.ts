import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { MongoServerError, type CreateCollectionOptions, type Db } from 'mongodb';
import { Collections } from './collections';
import { MONGO_DB } from './mongo.constants';

@Injectable()
export class SchemaService implements OnModuleInit {
  private readonly logger = new Logger(SchemaService.name);

  constructor(@Inject(MONGO_DB) private readonly db: Db) {}

  async onModuleInit(): Promise<void> {
    await this.ensureSchema();
    this.logger.log('coleções e índices verificados');
  }

  async ensureSchema(): Promise<void> {
    await this.createIfMissing(Collections.requestMetrics, {
      timeseries: { timeField: 'ts', metaField: 'meta', granularity: 'seconds' },
      expireAfterSeconds: 7 * 86_400,
    });

    await this.createIfMissing(Collections.orders, {
      validator: {
        $jsonSchema: {
          bsonType: 'object',
          required: ['customerId', 'createdAt', 'status', 'channel', 'items', 'total'],
          properties: {
            customerId: { bsonType: 'int' },
            createdAt: { bsonType: 'date' },
            status: { enum: ['delivered', 'shipped', 'pending', 'cancelled'] },
            channel: { enum: ['web', 'mobile'] },
            total: { bsonType: 'number', minimum: 0 },
            items: {
              bsonType: 'array',
              minItems: 1,
              items: {
                bsonType: 'object',
                required: ['productId', 'quantity', 'unitPrice'],
                properties: {
                  productId: { bsonType: 'int' },
                  quantity: { bsonType: 'int', minimum: 1 },
                  unitPrice: { bsonType: 'number', minimum: 0 },
                },
              },
            },
          },
        },
      },
      validationLevel: 'strict',
      validationAction: 'error',
    });

    const orders = this.db.collection(Collections.orders);
    await Promise.all([
      orders.createIndex({ createdAt: 1 }, { name: 'idx_createdAt' }),
      orders.createIndex({ status: 1, createdAt: 1 }, { name: 'idx_status_createdAt' }),
      orders.createIndex({ 'items.productId': 1 }, { name: 'idx_items_productId' }),
      this.db.collection(Collections.customers).createIndex({ 'address.state': 1 }, { name: 'idx_state' }),
      this.db.collection(Collections.promotions).createIndex({ endsAt: 1 }, { name: 'ttl_endsAt', expireAfterSeconds: 0 }),
    ]);
  }

  private async createIfMissing(name: string, options: CreateCollectionOptions): Promise<void> {
    const existing = await this.db.listCollections({ name }, { nameOnly: true }).toArray();
    if (existing.length > 0) return;
    try {
      await this.db.createCollection(name, options);
    } catch (err) {
      if (!(err instanceof MongoServerError && err.code === 48)) throw err;
    }
  }
}
