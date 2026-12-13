import { Global, Module } from '@nestjs/common';
import { CACHE_POLICY } from '../../infra/redis/cache-policy';
import { FeatureFlagsController } from './controllers/feature-flags.controller';
import { FeatureFlagsRepository } from './repositories/feature-flags.repository';
import { FeatureFlagsService } from './services/feature-flags.service';

@Global()
@Module({
  controllers: [FeatureFlagsController],
  providers: [FeatureFlagsService, FeatureFlagsRepository, { provide: CACHE_POLICY, useExisting: FeatureFlagsService }],
  exports: [CACHE_POLICY, FeatureFlagsService],
})
export class FeatureFlagsModule {}
