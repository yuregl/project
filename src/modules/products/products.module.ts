import { Module } from '@nestjs/common';
import { PromotionsModule } from '../promotions/promotions.module';
import { ProductsController } from './controllers/products.controller';
import { CatalogRepository } from './repositories/catalog.repository';
import { ProductsService } from './services/products.service';

@Module({
  imports: [PromotionsModule],
  controllers: [ProductsController],
  providers: [ProductsService, CatalogRepository],
})
export class ProductsModule {}
