import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ProductsService, type Product } from './products.service';
import type { ProductionEntry } from './stock';

@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Post()
  create(@Body() body: unknown): Promise<Product> {
    return this.products.create(body);
  }

  @Get()
  list(): Promise<Product[]> {
    return this.products.list();
  }

  @Get(':productId')
  get(@Param('productId') id: string): Promise<Product> {
    return this.products.get(id);
  }

  @Patch(':productId')
  update(
    @Param('productId') id: string,
    @Body() body: unknown,
  ): Promise<Product> {
    return this.products.update(id, body);
  }

  @Delete(':productId')
  @HttpCode(204)
  remove(@Param('productId') id: string): Promise<void> {
    return this.products.remove(id);
  }

  @Post(':productId/production-entries')
  produce(
    @Param('productId') id: string,
    @Body() body: unknown,
  ): Promise<ProductionEntry> {
    return this.products.produce(id, body);
  }
}
