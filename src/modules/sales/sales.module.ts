import { Module } from '@nestjs/common';
import { SalesController } from './controllers/sales.controller';
import { SalesRepository } from './repositories/sales.repository';
import { SalesService } from './services/sales.service';

@Module({
  controllers: [SalesController],
  providers: [SalesService, SalesRepository],
})
export class SalesModule {}
