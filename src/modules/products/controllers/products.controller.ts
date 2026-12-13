import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ProductsService } from '../services/products.service';

@Controller('api')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get('web/products/:id')
  async web(@Param('id', ParseIntPipe) id: number) {
    const page = await this.products.getPage(id);
    const { reviews } = page.product;
    return {
      ...page,
      reviewsSummary: {
        count: reviews.length,
        average: reviews.length ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10 : null,
      },
    };
  }

  @Get('mobile/products/:id')
  async mobile(@Param('id', ParseIntPipe) id: number) {
    const { product, related, promotion, finalPrice, degraded } = await this.products.getPage(id);
    return {
      id: product.id,
      title: product.title,
      image: product.thumbnail,
      price: product.price,
      finalPrice,
      badge: promotion?.label ?? null,
      rating: product.rating,
      inStock: product.stock > 0,
      related: related.slice(0, 3).map((r) => ({ id: r.id, title: r.title, image: r.thumbnail })),
      degraded,
    };
  }
}
