import { Controller, Get, Query } from '@nestjs/common';
import { SalesQueryDto } from '../dto/sales-query.dto';
import { SalesService } from '../services/sales.service';

@Controller('analytics/sales')
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @Get('overview')
  overview(@Query() q: SalesQueryDto) {
    return this.sales.overview(q);
  }

  @Get('top-products')
  topProducts(@Query() q: SalesQueryDto) {
    return this.sales.topProducts(q);
  }

  @Get('monthly')
  monthly(@Query() q: SalesQueryDto) {
    return this.sales.monthly(q);
  }

  @Get('top-customers-by-state')
  topCustomersByState(@Query() q: SalesQueryDto) {
    return this.sales.topCustomersByState(q);
  }
}
