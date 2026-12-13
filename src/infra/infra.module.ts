import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { appConfig } from './config/app.config';
import { MongoModule } from './database/mongo.module';
import { HttpModule } from './http/http.module';
import { ObservabilityModule } from './observability/observability.module';
import { RedisModule } from './redis/redis.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [appConfig], envFilePath: '.env' }),
    RedisModule,
    MongoModule,
    HttpModule,
    ObservabilityModule,
  ],
})
export class InfraModule {}
