import { Body, Controller, Delete, Param, ParseIntPipe, Put } from '@nestjs/common';
import { UpsertPromotionDto } from '../dto/upsert-promotion.dto';
import { PromotionsService } from '../services/promotions.service';

@Controller('admin/promotions')
export class PromotionsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Put(':productId')
  upsert(@Param('productId', ParseIntPipe) productId: number, @Body() dto: UpsertPromotionDto) {
    return this.promotions.upsert(productId, dto);
  }

  @Delete(':productId')
  remove(@Param('productId', ParseIntPipe) productId: number) {
    return this.promotions.remove(productId);
  }
}
