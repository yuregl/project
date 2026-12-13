import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { MongoClient, type Db } from 'mongodb';
import { appConfig } from '../config/app.config';
import { MONGO_CLIENT, MONGO_DB } from './mongo.constants';
import { SchemaService } from './schema.service';

@Global()
@Module({
  providers: [
    {
      provide: MONGO_CLIENT,
      inject: [appConfig.KEY],
      useFactory: async (config: ConfigType<typeof appConfig>): Promise<MongoClient> => {
        const client = new MongoClient(config.mongoUrl, { serverSelectionTimeoutMS: 5000, appName: 'bff-redis-mongo-lab' });
        await client.connect();
        return client;
      },
    },
    {
      provide: MONGO_DB,
      inject: [MONGO_CLIENT, appConfig.KEY],
      useFactory: (client: MongoClient, config: ConfigType<typeof appConfig>): Db => client.db(config.mongoDb),
    },
    SchemaService,
  ],
  exports: [MONGO_CLIENT, MONGO_DB, SchemaService],
})
export class MongoModule implements OnApplicationShutdown {
  constructor(@Inject(MONGO_CLIENT) private readonly client: MongoClient) {}

  async onApplicationShutdown(): Promise<void> {
    await this.client.close();
  }
}
