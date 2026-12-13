import { Module } from '@nestjs/common';
import { PromotionsController } from './controllers/promotions.controller';
import { PromotionsRepository } from './repositories/promotions.repository';
import { PromotionsWatcherService } from './services/promotions-watcher.service';
import { PromotionsService } from './services/promotions.service';

@Module({
  controllers: [PromotionsController],
  providers: [PromotionsService, PromotionsRepository, PromotionsWatcherService],
  exports: [PromotionsService],
})
export class PromotionsModule {}
